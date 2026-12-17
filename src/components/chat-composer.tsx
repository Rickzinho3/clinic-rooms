import {
  type ReactNode,
  type Ref,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  Pressable,
  Text,
  TextInput,
  type TextInputInstance,
  View,
} from "react-native";
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import { EASE_OUT } from "../styles/motion";

import { MaterialSymbol } from "./MaterialSymbol";
import { useAppTheme } from "../lib/theme-provider";

/**
 * Input próprio do chat (1.14.0), no lugar do PromptInput do beUI:
 * mesma estrutura (pílula com + de ações, campo, clip e câmera na
 * extrema direita, bolha de enviar separada), mas sem as animações
 * dele — nada de spring de layout, troca de ícone ou escala ao
 * pressionar. Ele aparece seco acima do teclado, igual ao WhatsApp.
 * A única animação é o crescimento gradual da altura quando o texto
 * quebra em várias linhas (transition de altura, sem travar).
 *
 * A citação mora dentro da pílula, como balão no topo dela (barra
 * lateral, nome, texto e X), igual à referência do WhatsApp.
 * Foto/documento não viram attachment aqui: selecionar abre a tela
 * própria de legenda (app/chat.tsx).
 */

const PILL_HEIGHT = 56;
const LINE_HEIGHT = 20;
const MAX_LINES = 6;
const FIELD_MIN = PILL_HEIGHT;
const FIELD_MAX = LINE_HEIGHT * MAX_LINES + 28;

export interface ChatComposerQuote {
  /** Nome exibido no balão ("Você" ou primeiro nome de quem enviou). */
  name: string;
  text: string;
  /** Cor do nome (verde pra você, cor da pessoa no grupo). */
  nameColor: string;
  /** Fundo do balão de citação dentro da pílula. */
  backgroundColor: string;
  /** Barra lateral do balão. */
  barColor: string;
  onCancel: () => void;
}

export interface ChatComposerAction {
  value: string;
  label: string;
  description?: string;
  icon: ReactNode;
}

export function ChatComposer({
  value,
  onValueChange,
  onSend,
  onFocus,
  disabled = false,
  quote,
  actions,
  onAction,
  clipActive = false,
  onClipPress,
  onCameraPress,
  ref,
}: {
  value: string;
  onValueChange: (value: string) => void;
  onSend: () => void;
  onFocus?: () => void;
  disabled?: boolean;
  quote?: ChatComposerQuote | null;
  actions: ChatComposerAction[];
  onAction: (action: string) => void;
  clipActive?: boolean;
  onClipPress: () => void;
  onCameraPress: () => void;
  ref?: Ref<TextInputInstance>;
}) {
  const { colors } = useAppTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  // Dropdown de acoes com a mesma animacao dos outros dropdowns
  // (menu.tsx): spring de abertura, fechamento curto com ease-out,
  // escala a partir do botao +. So o menu anima; o input fica seco.
  const [menuPresent, setMenuPresent] = useState(false);
  const menuProgress = useSharedValue(0);
  if (menuOpen && !menuPresent) setMenuPresent(true);
  const hideMenu = useCallback(() => setMenuPresent(false), []);
  useEffect(() => {
    if (!menuPresent) return;
    if (menuOpen) {
      menuProgress.value = withSpring(1, {
        stiffness: 380,
        damping: 30,
        mass: 0.6,
        reduceMotion: ReduceMotion.System,
      });
    } else {
      menuProgress.value = withTiming(
        0,
        { duration: 150, easing: EASE_OUT },
        (done) => {
          if (done) scheduleOnRN(hideMenu);
        },
      );
    }
  }, [hideMenu, menuOpen, menuPresent, menuProgress]);
  const menuStyle = useAnimatedStyle(() => {
    const progress = menuProgress.value;
    return {
      opacity: Math.min(1, progress * 1.8),
      transform: [{ scale: 0.55 + Math.max(0, progress) * 0.45 }],
    };
  });
  // Altura do campo: cresce com as quebras de linha numa transition
  // curta e seca (sem spring), até o teto; depois rola por dentro.
  const fieldHeight = useSharedValue(FIELD_MIN);
  const contentHeightRef = useRef(FIELD_MIN);
  const fieldStyle = useAnimatedStyle(() => ({
    height: fieldHeight.value,
  }));

  const canSend = value.trim().length > 0 && !disabled;

  useEffect(() => {
    if (disabled) setMenuOpen(false);
  }, [disabled]);

  function onContentSizeChange(height: number) {
    // contentSize já inclui o padding vertical do campo.
    const target = Math.min(
      FIELD_MAX,
      Math.max(FIELD_MIN, Math.ceil(height)),
    );
    if (Math.abs(target - contentHeightRef.current) < 1) return;
    contentHeightRef.current = target;
    fieldHeight.value = withTiming(target, { duration: 160 });
  }

  const iconButton = (
    label: string,
    onPress: () => void,
    children: ReactNode,
    width = 40,
  ) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      android_ripple={{ color: "transparent" }}
      style={{
        height: PILL_HEIGHT,
        width,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {children}
    </Pressable>
  );

  return (
    <View style={{ position: "relative" }}>
      {menuPresent ? (
        <>
          {/* Fecha o menu tocando fora. */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Fechar ações"
            onPress={() => setMenuOpen(false)}
            style={{
              position: "absolute",
              left: -16,
              right: -16,
              bottom: 0,
              height: 400,
            }}
          />
          <Animated.View
            pointerEvents={menuOpen ? "auto" : "none"}
            style={[menuStyle, {
              position: "absolute",
              left: 0,
              bottom: PILL_HEIGHT + 8,
              transformOrigin: ["0%", "100%", 0],
              minWidth: 260,
              maxWidth: 320,
              borderRadius: 20,
              paddingVertical: 6,
              backgroundColor: colors.surface,
              borderWidth: 1,
              borderColor: colors.border,
              shadowColor: "#000000",
              shadowOpacity: 0.18,
              shadowRadius: 12,
              shadowOffset: { width: 0, height: 4 },
              elevation: 8,
              zIndex: 10,
            }]}
          >
            {actions.map((action) => (
              <Pressable
                key={action.value}
                accessibilityRole="button"
                accessibilityLabel={action.label}
                onPress={() => {
                  setMenuOpen(false);
                  onAction(action.value);
                }}
                android_ripple={{ color: "transparent" }}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  paddingHorizontal: 14,
                  paddingVertical: 10,
                }}
              >
                {/* Caixa fixa centrada: o glifo da fonte de ícones
                    tem respiro próprio e desalinhava do texto. */}
                <View
                  style={{
                    height: 24,
                    width: 24,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {action.icon}
                </View>
                <View
                  style={{
                    flex: 1,
                    minWidth: 0,
                    justifyContent: "center",
                  }}
                >
                  <Text
                    style={{
                      fontSize: 15,
                      lineHeight: 20,
                      fontWeight: "600",
                      includeFontPadding: false,
                      textAlignVertical: "center",
                      color: colors.foreground,
                    }}
                  >
                    {action.label}
                  </Text>
                  {action.description ? (
                    <Text
                      style={{
                        fontSize: 12.5,
                        lineHeight: 16,
                        includeFontPadding: false,
                        textAlignVertical: "center",
                        color: colors.muted,
                      }}
                    >
                      {action.description}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            ))}
          </Animated.View>
        </>
      ) : null}

      <View
        style={{
          flexDirection: "row",
          alignItems: "flex-end",
          gap: 8,
        }}
      >
        {/* Pílula da mensagem */}
        <View
          style={{
            flex: 1,
            minWidth: 0,
            borderRadius: 28,
            paddingHorizontal: 4,
            backgroundColor: colors.surface,
            opacity: disabled ? 0.6 : 1,
          }}
        >
          {quote ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                marginTop: 6,
                marginHorizontal: 4,
                borderRadius: 16,
                overflow: "hidden",
                backgroundColor: quote.backgroundColor,
              }}
            >
              <View
                style={{
                  width: 4,
                  alignSelf: "stretch",
                  backgroundColor: quote.barColor,
                }}
              />
              <View
                style={{
                  flex: 1,
                  minWidth: 0,
                  paddingLeft: 10,
                  paddingVertical: 7,
                }}
              >
                <Text
                  numberOfLines={1}
                  style={{
                    fontSize: 13.5,
                    fontWeight: "700",
                    color: quote.nameColor,
                  }}
                >
                  {quote.name}
                </Text>
                <Text
                  numberOfLines={1}
                  style={{ fontSize: 13.5, color: colors.muted }}
                >
                  {quote.text}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cancelar citação"
                onPress={quote.onCancel}
                android_ripple={{ color: "transparent" }}
                style={{
                  height: 36,
                  width: 36,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <MaterialSymbol
                  name="close"
                  size={18}
                  color={colors.muted}
                />
              </Pressable>
            </View>
          ) : null}

          <View
            style={{
              flexDirection: "row",
              alignItems: "flex-end",
              minHeight: PILL_HEIGHT,
            }}
          >
            {iconButton(
              "Ações do app",
              () => setMenuOpen((open) => !open),
              <MaterialSymbol
                name="add"
                size={26}
                color={menuOpen ? colors.primary : colors.foreground}
              />,
              48,
            )}
            <Animated.View style={[{ flex: 1, minWidth: 0 }, fieldStyle]}>
              <TextInput
                ref={ref}
                multiline
                value={value}
                onChangeText={onValueChange}
                onFocus={onFocus}
                editable={!disabled}
                placeholder="Mensagem"
                accessibilityLabel="Mensagem do chat"
                placeholderTextColor={colors.muted}
                cursorColor={colors.foreground}
                selectionColor={colors.foreground}
                maxLength={5000}
                onContentSizeChange={(event) =>
                  onContentSizeChange(event.nativeEvent.contentSize.height)
                }
                style={{
                  flex: 1,
                  fontSize: 16,
                  lineHeight: LINE_HEIGHT,
                  color: colors.foreground,
                  paddingHorizontal: 6,
                  // Uma linha: texto/placeholder centrados na altura
                  // da pílula (56). Multilinha cresce a partir daí.
                  paddingTop: 18,
                  paddingBottom: 18,
                  textAlignVertical: "top",
                  includeFontPadding: false,
                }}
              />
            </Animated.View>
            {iconButton(
              "Anexar documento ou foto",
              onClipPress,
              <MaterialSymbol
                name="attach_file"
                size={24}
                color={clipActive ? colors.primary : colors.muted}
              />,
            )}
            {iconButton(
              "Tirar foto",
              onCameraPress,
              <MaterialSymbol
                name="photo_camera"
                size={24}
                color={colors.muted}
              />,
            )}
          </View>
        </View>

        {/* Bolha de enviar, separada à direita, mesma altura da pílula */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Enviar mensagem"
          accessibilityState={{ disabled: !canSend }}
          disabled={!canSend}
          onPress={onSend}
          android_ripple={{ color: "transparent" }}
          style={{
            height: PILL_HEIGHT,
            width: PILL_HEIGHT,
            borderRadius: PILL_HEIGHT / 2,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: canSend ? colors.primary : colors.surface,
            opacity: disabled ? 0.6 : 1,
          }}
        >
          <MaterialSymbol
            name="send"
            size={28}
            color={canSend ? colors.onPrimary : colors.muted}
          />
        </Pressable>
      </View>
    </View>
  );
}
