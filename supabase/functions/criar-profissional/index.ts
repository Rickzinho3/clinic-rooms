// Edge Function `criar-profissional` — cadastro de profissionais pelo app.
//
// Segurança: a chave secreta (service_role) só existe aqui, no servidor do
// Supabase (variáveis automáticas das Edge Functions). Antes de criar
// qualquer conta, validamos o JWT de quem chama e conferimos no banco que
// é administração ATIVA (admin ou desenvolvedor). Sem isso, 401/403 e
// nada é criado.
//
// Schema real de public.profiles (fundação + perfil_foto): id,
// display_name, email, role, status, avatar_path, created_at,
// updated_at. NÃO existe coluna `cor` (cor é de rooms.color) e esta
// função NÃO insere em profiles: quem cria o perfil é o trigger
// handle_new_user. Qualquer insert manual aqui com coluna inventada
// quebra o cadastro com erro de schema cache.
//
// Implantação (uma vez, pelo Henrique): ver docs/backend.md, seção
// "Cadastro de profissionais pelo app".
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// Chaves novas do Supabase chegam como JSON ({ "default": "sb_..." }) em
// SUPABASE_PUBLISHABLE_KEYS / SUPABASE_SECRET_KEYS. As variáveis legadas
// SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY podem continuar existindo
// mesmo com as chaves legadas desativadas — usar só elas faz o PostgREST
// recusar a consulta (foi o erro "conferir sua permissão"). Preferimos as
// novas e caímos para as legadas em projetos antigos.
function envKey(jsonName: string, legacyName: string): string | undefined {
  const raw = Deno.env.get(jsonName);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const value = parsed.default ??
        Object.values(parsed).find((v) => typeof v === "string");
      if (typeof value === "string" && value) return value;
    } catch {
      // Valor não-JSON: trata como a própria chave.
      return raw;
    }
  }
  return Deno.env.get(legacyName) || undefined;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return json({ error: "Método não permitido." }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = envKey("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY");
  const serviceKey = envKey(
    "SUPABASE_SECRET_KEYS",
    "SUPABASE_SERVICE_ROLE_KEY",
  );
  if (!supabaseUrl || !anonKey || !serviceKey) {
    return json(
      { error: "Função de cadastro mal configurada no servidor." },
      500,
    );
  }

  const authorization = req.headers.get("Authorization") ?? "";
  if (!authorization.startsWith("Bearer ")) {
    return json({ error: "Sua sessão expirou. Saia e entre de novo." }, 401);
  }

  // Quem chama? Cliente com o JWT dela (RLS valendo) só para identificar.
  const caller = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
  });
  const { data: userData, error: userError } = await caller.auth.getUser();
  if (userError || !userData.user) {
    return json({ error: "Sua sessão expirou. Saia e entre de novo." }, 401);
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Só administração ativa (admin ou desenvolvedor) cadastra.
  // Conferido no banco, não no que o app afirma. A leitura do PRÓPRIO
  // perfil vai com o JWT de quem chama: a policy profiles_select libera
  // id = auth.uid(), então a conferência não depende da chave secreta
  // (que fica só para criar a conta). RLS aqui é aliada, não obstáculo.
  const { data: callerProfile, error: profileError } = await caller
    .from("profiles")
    .select("role, status")
    .eq("id", userData.user.id)
    .maybeSingle();
  if (profileError) {
    console.error("criar-profissional: conferir permissão", profileError);
    return json(
      {
        error:
          `Não foi possível conferir sua permissão agora. (${profileError.code}: ${profileError.message})`,
      },
      500,
    );
  }
  if (
    !callerProfile ||
    (callerProfile.role !== "admin" &&
      callerProfile.role !== "desenvolvedor") ||
    callerProfile.status !== "ativo"
  ) {
    return json(
      {
        error:
          "Sua conta não tem permissão de administração para cadastrar profissionais.",
      },
      403,
    );
  }

  let body: {
    displayName?: unknown;
    email?: unknown;
    role?: unknown;
    password?: unknown;
  };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Dados inválidos. Confira o formulário." }, 400);
  }

  const displayName =
    typeof body.displayName === "string" ? body.displayName.trim() : "";
  const email =
    typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const role = body.role === "admin" ? "admin" : "profissional";
  const password = typeof body.password === "string" ? body.password : "";

  if (displayName.length < 2 || displayName.length > 80) {
    return json({ error: "Use um nome entre 2 e 80 caracteres." }, 400);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ error: "Confira o e-mail da profissional." }, 400);
  }
  if (password.length < 8) {
    return json(
      { error: "Use pelo menos 8 caracteres na senha inicial." },
      400,
    );
  }

  // Cria a conta já confirmada; o trigger handle_new_user cria o perfil
  // (profissional/ativo, nome vindo do user_metadata).
  const { data: created, error: createError } =
    await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { display_name: displayName },
    });
  if (createError || !created.user) {
    const message = (createError?.message ?? "").toLowerCase();
    if (
      message.includes("already") ||
      message.includes("registered") ||
      message.includes("exists")
    ) {
      return json(
        { error: "Já existe uma conta com este e-mail." },
        409,
      );
    }
    if (message.includes("password")) {
      return json(
        {
          error:
            "O servidor recusou a senha inicial. Use uma senha mais forte e tente de novo.",
        },
        400,
      );
    }
    return json(
      { error: "Não foi possível criar a conta agora. Tente de novo." },
      500,
    );
  }

  // Papel pedido (o trigger nasce profissional; admin é ajuste explícito).
  // Se falhar, desfaz a conta para não deixar acesso pela metade.
  if (role === "admin") {
    const { error: roleError } = await admin
      .from("profiles")
      .update({ role: "admin" })
      .eq("id", created.user.id);
    if (roleError) {
      await admin.auth.admin.deleteUser(created.user.id);
      return json(
        { error: "Não foi possível concluir o cadastro. Tente de novo." },
        500,
      );
    }
  }

  const { data: profile, error: fetchError } = await admin
    .from("profiles")
    .select(
      "id, display_name, email, role, status, avatar_path, created_at, updated_at",
    )
    .eq("id", created.user.id)
    .maybeSingle();
  if (fetchError || !profile) {
    return json(
      {
        error:
          "A conta foi criada, mas o perfil não foi encontrado. Confira a lista de profissionais.",
      },
      500,
    );
  }

  return json({ profile }, 201);
});
