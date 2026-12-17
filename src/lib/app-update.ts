import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import * as IntentLauncher from "expo-intent-launcher";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { APP_VERSION } from "./config";

/**
 * Atualização do app (mesmo sistema do Orbit, sem OTA): consulta a
 * release mais recente do clinic-rooms (público) no GitHub, compara
 * com a versão instalada e, quando a pessoa aceita, baixa o APK aqui
 * mesmo (com progresso) e abre o instalador do Android.
 *
 * A release é publicada pelo workflow de build: tag app-v<versão> com
 * o asset superar-app-<versão>.apk. Sem release publicada, a consulta
 * falha com o erro real — nada de fingir que está atualizado.
 */

export type AppUpdateInfo = {
  version: string;
  apkUrl: string;
  size: number | null;
  publishedAt: string | null;
  notes: string | null;
};

const RELEASES_API =
  "https://api.github.com/repos/Rickzinho3/clinic-rooms/releases/latest";
const DISMISSED_KEY = "superar.app-update-dismissed-version";
const NOTIFIED_KEY = "superar.app-update-notified-version";

export const currentAppVersion = APP_VERSION;

/**
 * Compara versões semver "x.y.z" (com pré-release opcional):
 * positivo se a > b, negativo se a < b, 0 se iguais.
 */
export function compareVersions(a: string, b: string): number {
  const parse = (version: string) => {
    const [core, pre] = version.replace(/^v/, "").split("-", 2);
    return {
      parts: core.split(".").map((part) => Number(part) || 0),
      pre: pre ? pre.split(".") : null,
    };
  };
  const va = parse(a);
  const vb = parse(b);
  for (let i = 0; i < 3; i++) {
    const diff = (va.parts[i] ?? 0) - (vb.parts[i] ?? 0);
    if (diff !== 0) return diff;
  }
  if (!va.pre && !vb.pre) return 0;
  if (!va.pre) return 1; // release final > pré-release
  if (!vb.pre) return -1;
  for (let i = 0; i < Math.max(va.pre.length, vb.pre.length); i++) {
    const pa = va.pre[i];
    const pb = vb.pre[i];
    if (pa === undefined) return -1;
    if (pb === undefined) return 1;
    const na = Number(pa);
    const nb = Number(pb);
    if (!Number.isNaN(na) && !Number.isNaN(nb)) {
      if (na !== nb) return na - nb;
    } else if (pa !== pb) {
      return pa < pb ? -1 : 1;
    }
  }
  return 0;
}

type GitHubRelease = {
  tag_name?: string;
  body?: string | null;
  published_at?: string | null;
  assets?: {
    name?: string;
    browser_download_url?: string;
    size?: number;
  }[];
};

/** Release mais recente publicada, seja ela mais nova ou não. */
export async function fetchLatestAppUpdate(): Promise<AppUpdateInfo> {
  let response: Response;
  try {
    response = await fetch(RELEASES_API, {
      headers: { Accept: "application/vnd.github+json" },
    });
  } catch (error) {
    throw new Error(
      `Sem conexão com o GitHub: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  if (response.status === 404) {
    throw new Error("Nenhuma release publicada ainda no GitHub.");
  }
  if (!response.ok) {
    throw new Error(`GitHub respondeu ${response.status} ao consultar a release.`);
  }
  const release = (await response.json()) as GitHubRelease;
  const version = (release.tag_name ?? "").replace(/^app-v/, "").replace(/^v/, "");
  if (!version) {
    throw new Error("A release mais recente não tem versão na tag.");
  }
  const assets = release.assets ?? [];
  const apk =
    assets.find((asset) => asset.name === `superar-app-${version}.apk`) ??
    assets.find((asset) => asset.name?.endsWith(".apk"));
  if (!apk?.browser_download_url) {
    throw new Error(`A release ${version} não tem APK para baixar.`);
  }
  return {
    version,
    apkUrl: apk.browser_download_url,
    size: apk.size ?? null,
    publishedAt: release.published_at ?? null,
    notes: release.body?.trim() || null,
  };
}

/**
 * Nova versão disponível e ainda não dispensada nesta versão.
 * Nunca oferece downgrade: release igual ou mais antiga retorna null.
 */
/**
 * Notificação local de nova versão (1.17.0), uma vez por versão.
 * Desde a 1.19.0 o servidor também avisa por push com o app
 * fechado (preferência "Atualizações do app"); esta local é a
 * rede de segurança de quem volta ao app sem o push ter chegado,
 * e não duplica se o aviso do servidor já está na bandeja. Só avisa
 * com a permissão de notificação já concedida (não pede permissão
 * só por causa da atualização) e tocar abre Configurações →
 * Atualizações.
 */
export async function notifyAppUpdateOnce(
  update: AppUpdateInfo,
): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    const notified = await AsyncStorage.getItem(NOTIFIED_KEY).catch(
      () => null,
    );
    if (notified === update.version) return;
    // Push do servidor (1.19.0) já avisou desta versão e está na
    // bandeja: não duplica com a notificação local ao voltar.
    const presented = await Notifications.getPresentedNotificationsAsync()
      .catch(() => []);
    const serverAlreadyNotified = presented.some(
      (notification) =>
        notification.request.content.data?.type === "app_update" &&
        notification.request.content.data?.version === update.version,
    );
    if (serverAlreadyNotified) {
      await AsyncStorage.setItem(NOTIFIED_KEY, update.version).catch(
        () => undefined,
      );
      return;
    }
    const permission = await Notifications.getPermissionsAsync();
    if (permission.status !== "granted") return;
    await Notifications.scheduleNotificationAsync({
      content: {
        title: "Nova versão do Superar disponível",
        body: `A versão ${update.version} já pode ser instalada. Toque para atualizar.`,
        sound: "default",
        data: {
          route: "/configuracoes/atualizacoes",
          type: "app_update",
          version: update.version,
        },
      },
      trigger:
        Platform.OS === "android"
          ? { channelId: "default" }
          : null,
    });
    await AsyncStorage.setItem(NOTIFIED_KEY, update.version).catch(
      () => undefined,
    );
  } catch {
    // Avisar é acessório: falhar aqui nunca trava abrir o app.
  }
}

export async function checkForAppUpdate(options?: {
  /** Avisar por notificação local (volta ao primeiro plano). */
  notify?: boolean;
}): Promise<AppUpdateInfo | null> {
  const update = await fetchLatestAppUpdate();
  if (compareVersions(update.version, currentAppVersion) <= 0) return null;
  if (options?.notify) await notifyAppUpdateOnce(update);
  const dismissed = await AsyncStorage.getItem(DISMISSED_KEY).catch(() => null);
  if (dismissed === update.version) return null;
  return update;
}

export async function dismissAppUpdate(version: string) {
  await AsyncStorage.setItem(DISMISSED_KEY, version).catch(() => {});
}

export type DownloadProgress = {
  /** 0 a 1 */
  fraction: number;
  written: number;
  total: number;
};

/**
 * Baixa o APK com progresso e abre o instalador do Android.
 * Retorna uma função de cancelamento via `cancelRef`.
 */
export async function downloadAndInstallUpdate(
  update: AppUpdateInfo,
  onProgress: (progress: DownloadProgress) => void,
  cancelRef: { cancel?: () => Promise<void> },
): Promise<void> {
  if (Platform.OS !== "android") {
    throw new Error("A instalação pelo app só funciona no Android.");
  }
  const target = `${FileSystem.cacheDirectory}superar-app-${update.version}.apk`;
  await FileSystem.deleteAsync(target, { idempotent: true }).catch(() => {});

  const download = FileSystem.createDownloadResumable(
    update.apkUrl,
    target,
    {},
    (progress) => {
      const total =
        progress.totalBytesExpectedToWrite > 0
          ? progress.totalBytesExpectedToWrite
          : (update.size ?? 0);
      onProgress({
        fraction:
          total > 0 ? Math.min(1, progress.totalBytesWritten / total) : 0,
        written: progress.totalBytesWritten,
        total,
      });
    },
  );
  cancelRef.cancel = async () => {
    await download.cancelAsync().catch(() => {});
  };

  const result = await download.downloadAsync();
  if (!result?.uri) {
    throw new Error("Download cancelado ou incompleto.");
  }

  const info = await FileSystem.getInfoAsync(result.uri);
  if (!info.exists || (update.size && info.size !== update.size)) {
    throw new Error("O arquivo baixado está incompleto. Tente de novo.");
  }

  const contentUri = await FileSystem.getContentUriAsync(result.uri);
  await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
    data: contentUri,
    flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
    type: "application/vnd.android.package-archive",
  });
}

export type DownloadedUpdateFiles = {
  /** Quantos APKs de atualização estão guardados neste aparelho. */
  count: number;
  /** Soma dos tamanhos, em bytes. */
  bytes: number;
};

/**
 * APKs de atualização já baixados (mesmo comportamento do Orbit):
 * ficam no cache com nome superar-app-<versão>.apk depois de instalar
 * e só ocupam espaço. Lista o que há guardado para a tela de
 * Armazenamento mostrar e apagar. Sem cache (web/Expo Go sem
 * download), retorna vazio honesto.
 */
export async function getDownloadedUpdateFiles(): Promise<DownloadedUpdateFiles> {
  const dir = FileSystem.cacheDirectory;
  if (!dir) return { count: 0, bytes: 0 };
  const names = await FileSystem.readDirectoryAsync(dir).catch(() => []);
  const apks = names.filter(
    (name) => name.startsWith("superar-app-") && name.endsWith(".apk"),
  );
  let bytes = 0;
  for (const name of apks) {
    const info = await FileSystem.getInfoAsync(`${dir}${name}`).catch(
      () => null,
    );
    if (info?.exists && !info.isDirectory) bytes += info.size;
  }
  return { count: apks.length, bytes };
}

/** Apaga os APKs de atualização guardados; retorna quantos saíram. */
export async function deleteDownloadedUpdateFiles(): Promise<number> {
  const dir = FileSystem.cacheDirectory;
  if (!dir) return 0;
  const names = await FileSystem.readDirectoryAsync(dir).catch(() => []);
  const apks = names.filter(
    (name) => name.startsWith("superar-app-") && name.endsWith(".apk"),
  );
  let deleted = 0;
  for (const name of apks) {
    const ok = await FileSystem.deleteAsync(`${dir}${name}`, {
      idempotent: true,
    })
      .then(() => true)
      .catch(() => false);
    if (ok) deleted += 1;
  }
  return deleted;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}
