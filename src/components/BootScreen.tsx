import { StatusBar } from "expo-status-bar";
import { Image, Text, View } from "react-native";

import { Logo } from "./Logo";

/**
 * Tela de abertura, igual à do Orbit: logo-light do Entre Salas (cérebro em contorno, SVG)
 * centralizada sobre fundo branco (nos dois temas) e, no rodapé,
 * "Powered by [logo Nexus] Nexus Connect".
 *
 * Estilos inline e nenhum carregamento de fonte/animação de propósito:
 * é a primeira tela do app e precisa aparecer sempre, sem depender de
 * Uniwind, de splash presa ou de hideAsync. Quem chama decide quando
 * sair dela (sessão/fonte com timeout no layout raiz) — ela nunca
 * bloqueia a abertura por conta própria.
 */
export function BootScreen() {
  return (
    <View
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "#ffffff",
        paddingHorizontal: 24,
      }}
    >
      {/* Fundo branco pede ícones escuros na barra de status, mesmo
          com o aparelho no tema escuro. */}
      <StatusBar style="dark" />
      <Logo size={168} color="#0a0a0a" />
      <View
        style={{
          position: "absolute",
          bottom: 40,
          left: 0,
          right: 0,
          alignItems: "center",
          gap: 4,
        }}
      >
        <Text style={{ fontSize: 13, color: "#5f6368" }}>Powered by</Text>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
          }}
        >
          <Image
            source={require("../../assets/nexus_connect_logo.png")}
            style={{ width: 20, height: 20 }}
            resizeMode="contain"
            accessibilityLabel="Nexus Connect"
          />
          <Text style={{ fontSize: 13, fontWeight: "600", color: "#1c1c1e" }}>
            Nexus Connect
          </Text>
        </View>
      </View>
    </View>
  );
}
