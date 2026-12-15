import {
  Children,
  cloneElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from "react";
import { Pressable, Text, View } from "react-native";
import { Image, type ImageSourcePropType } from "react-native";

import { useAppTheme } from "../lib/theme-provider";
import { GradientName } from "./GradientName";
import { ProfileAvatar } from "./ProfileAvatar";
import { MaterialSymbol, type MaterialSymbolName } from "./MaterialSymbol";

/**
 * Sistema visual agrupado (lapidação 0.8.0), no espírito da foto de
 * referência das configurações do Orbit — mas com a identidade do
 * Entre Salas (tokens claro/escuro existentes, nada de cor copiada):
 * rótulo pequeno de seção + card arredondado agrupando linhas com
 * ícone Material à esquerda, rótulo, valor opcional à direita,
 * chevron opcional e divisor fino entre linhas.
 */

/** Rótulo pequeno acima de um card agrupado (ex.: "Conta", "Sobre"). */
export function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <Text className="mb-2 px-1 text-sm font-medium text-muted">{children}</Text>
  );
}

/**
 * Card que agrupa linhas: superfície, borda do token, raio ~28 e
 * recorte dos cantos. Os divisores entre as linhas são injetados
 * automaticamente (todas menos a última) — passe só `GroupedRow`s
 * como filhos diretos.
 */
export function GroupedCard({ children }: { children: ReactNode }) {
  const rows = Children.toArray(children).filter(isValidElement);
  return (
    <View className="overflow-hidden rounded-[28px] border border-border bg-surface">
      {rows.map((row, index) =>
        cloneElement(row as ReactElement<{ divider?: boolean }>, {
          divider: index < rows.length - 1,
        }),
      )}
    </View>
  );
}

/** Seção completa: rótulo + card agrupado. */
export function GroupedSection({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <View>
      <SectionLabel>{label}</SectionLabel>
      <GroupedCard>{children}</GroupedCard>
    </View>
  );
}

export interface GroupedRowProps {
  /** Ícone Material à esquerda (omitir quando usar `leading`). */
  icon?: MaterialSymbolName;
  img?: ImageSourcePropType;
  /** Conteúdo à esquerda no lugar do ícone (ex.: bolinha da sala, avatar). */
  leading?: ReactNode;
  label: string;
  /** Rótulo customizado (ex.: nome em gradiente); substitui o texto de `label`. */
  labelNode?: ReactNode;
  /** Linha secundária curta sob o rótulo (opcional). */
  detail?: string;
  /** Valor à direita, antes do chevron (opcional). */
  value?: string;
  /** Mostra o chevron de navegação à direita. */
  chevron?: boolean;
  /** Linha destrutiva (ex.: sair da conta, remover). */
  destructive?: boolean;
  disabled?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  /** Injetado pelo GroupedCard; não passe manualmente. */
  divider?: boolean;
}

/** Linha de um card agrupado. Sem `onPress`, é só leitura. */
export function GroupedRow({
  icon,
  img,
  leading,
  label,
  labelNode,
  detail,
  value,
  chevron = false,
  destructive = false,
  disabled = false,
  onPress,
  accessibilityLabel,
  divider = false,
}: GroupedRowProps) {
  const { colors } = useAppTheme();
  const iconColor = destructive ? colors.destructive : colors.primary;

  const content = (
    <View
      className={`min-h-[60px] flex-row items-center gap-3.5 px-5 py-3.5 ${
        divider ? "border-b border-border" : ""
      } ${disabled ? "opacity-50" : ""}`}
    >
      {leading ??
        (icon ? (
          <MaterialSymbol name={icon} size={24} color={iconColor} />
        ) : img ? <Image source={img} resizeMode="contain" style={{ width: 24, height: 24 }} /> : null)}
      <View className="flex-1">
        {labelNode ?? (
          <Text
            className={`text-base ${destructive ? "font-medium text-destructive" : "text-foreground"}`}
            numberOfLines={1}
          >
            {label}
          </Text>
        )}
        {detail ? (
          <Text className="mt-0.5 text-sm leading-5 text-muted">{detail}</Text>
        ) : null}
      </View>
      {value ? (
        <Text className="max-w-[55%] text-right text-sm leading-5 text-muted">
          {value}
        </Text>
      ) : null}
      {chevron ? (
        <MaterialSymbol name="chevron_right" size={20} color={colors.muted} />
      ) : null}
    </View>
  );

  if (!onPress) return content;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        accessibilityLabel ?? (value ? `${label}: ${value}` : label)
      }
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className="active:opacity-60"
    >
      {content}
    </Pressable>
  );
}

/**
 * Card da usuária no topo das Configurações: avatar circular com a
 * inicial do nome (ou ícone, sem nome), nome, e-mail e papel.
 */
export function UserCard({
  name,
  email,
  role,
  avatarPath,
  gradientName = false,
  nameSuffix,
  onPress,
}: {
  name: string;
  /** Trecho após o nome, fora do gradiente (ex.: " (você)"). */
  nameSuffix?: string;
  email?: string;
  role?: string;
  avatarPath?: string | null;
  /** Nome em gradiente índigo → rosé (cargo Desenvolvedor). */
  gradientName?: boolean;
  /** Quando presente, o card inteiro vira o botão de editar o perfil. */
  onPress?: () => void;
}) {
  const { colors } = useAppTheme();
  const content = (
    <View className="flex-row items-center gap-4 rounded-[28px] border border-border bg-surface px-5 py-5">
      <ProfileAvatar name={name} avatarPath={avatarPath} size={64} />
      <View className="flex-1">
        {gradientName && name ? (
          <GradientName
            name={name}
            suffix={nameSuffix}
            className="text-lg font-semibold"
          />
        ) : (
          <Text className="text-lg font-semibold text-foreground" numberOfLines={1}>
            {name ? `${name}${nameSuffix ?? ""}` : "—"}
          </Text>
        )}
        {email ? (
          <Text className="mt-0.5 text-sm text-muted" numberOfLines={1}>
            {email}
          </Text>
        ) : null}
        {role ? (
          <View
            className="mt-2 self-start rounded-full px-2.5 py-0.5"
            style={{ backgroundColor: colors.primarySoft }}
          >
            <Text
              className="text-xs font-medium"
              style={{ color: colors.primary }}
            >
              {role}
            </Text>
          </View>
        ) : null}
      </View>
      {onPress ? (
        <MaterialSymbol name="chevron_right" size={22} color={colors.muted} />
      ) : null}
    </View>
  );
  if (!onPress) return content;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Editar perfil de ${name}`}
      onPress={onPress}
      className="active:opacity-70"
    >
      {content}
    </Pressable>
  );
}
