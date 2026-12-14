import { useEffect, useState } from "react";
import { Image, Text, useColorScheme, View } from "react-native";

import { initialsOf, signedAvatarUrl } from "../lib/avatar";
import { palette } from "../lib/theme";
import { MaterialSymbol } from "./MaterialSymbol";

/**
 * Avatar circular da profissional: foto de perfil quando existe
 * (URL assinada do bucket privado), iniciais como fallback.
 */
export function ProfileAvatar({
  name,
  avatarPath,
  size = 44,
  fallbackBackground,
  fallbackForeground,
}: {
  name: string;
  avatarPath?: string | null;
  size?: number;
  fallbackBackground?: string;
  fallbackForeground?: string;
}) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];
  const [loaded, setLoaded] = useState<{
    path: string;
    url: string | null;
  } | null>(null);
  const url = loaded && loaded.path === avatarPath ? loaded.url : null;

  useEffect(() => {
    let alive = true;
    if (avatarPath) {
      void signedAvatarUrl(avatarPath).then((signed) => {
        if (alive) setLoaded({ path: avatarPath, url: signed });
      });
    }
    return () => {
      alive = false;
    };
  }, [avatarPath]);

  const radius = size / 2;
  if (url) {
    return (
      <Image
        source={{ uri: url }}
        accessibilityLabel={`Foto de ${name}`}
        style={{
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: colors.primarySoft,
        }}
      />
    );
  }
  const initial = name.trim().charAt(0).toUpperCase();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: fallbackBackground ?? colors.primarySoft,
      }}
    >
      {initial ? (
        <Text
          style={{
            fontSize: Math.max(10, Math.round(size * 0.36)),
            fontWeight: "700",
            color: fallbackForeground ?? colors.primary,
          }}
        >
          {size >= 36 ? initialsOf(name) : initial}
        </Text>
      ) : (
        <MaterialSymbol
          name="person"
          size={Math.round(size * 0.55)}
          color={fallbackForeground ?? colors.primary}
          filled
        />
      )}
    </View>
  );
}
