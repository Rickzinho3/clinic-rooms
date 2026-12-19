import {
  memo,
  type ReactNode,
  type Ref,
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
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import { MaterialSymbol } from "./MaterialSymbol";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "./menu/menu";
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
 *
 * Performance (1.16.0): o texto digitado (draft) mora AQUI dentro,
 * não no componente principal do chat — cada tecla redesenha só o
 * composer, não as 200 bolhas da conversa. O pai só recebe o texto
 * no envio (onSend) e um aviso leve a cada mudança para o sinal de
 * "digitando" (onDraftChange, sem estado no pai). O rascunho de
 * cada conversa fica guardado por draftKey neste módulo, então
 * sair e voltar para a mesma conversa não apaga o que foi digitado.
 */

/** Rascunho por conversa, fora do React: sobrevive à troca de conversa. */
const draftsByKey = new Map<string, string>();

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

export const ChatComposer = memo(function ChatComposer({
  draftKey,
  onDraftChange,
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
  /** Identidade da conversa aberta: separa o rascunho de cada uma. */
  draftKey: string;
  /** Aviso leve a cada tecla (sinal de "digitando"); sem estado no pai. */
  onDraftChange?: (value: string) => void;
  /** Recebe o texto e o campo já limpa aqui dentro. */
  onSend: (text: string) => void;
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
  const [value, setValue] = useState(
    () => draftsByKey.get(draftKey) ?? "",
  );
  // Trocou de conversa sem remontar: restaura o rascunho dela.
  const [valueKey, setValueKey] = useState(draftKey);
  if (valueKey !== draftKey) {
    setValueKey(draftKey);
    setValue(draftsByKey.get(draftKey) ?? "");
  }
  function onValueChange(next: string) {
    setValue(next);
    if (next) draftsByKey.set(draftKey, next);
    else draftsByKey.delete(draftKey);
    onDraftChange?.(next);
  }
  function handleSend() {
    const text = value;
    if (!text.trim() || disabled) return;
    onValueChange("");
    onSend(text);
  }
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
    <View
      style={{
        position: "relative",
        zIndex: menuOpen ? 30 : undefined,
        elevation: menuOpen ? 30 : undefined,
      }}
    >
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
            {/* Ações do app: dropdown do beUI, igual aos outros
                menus; só ele anima, o input continua seco. */}
            <View
              style={{
                position: "relative",
                zIndex: menuOpen ? 30 : undefined,
              }}
            >
            <Menu open={menuOpen} onOpenChange={setMenuOpen}>
              <MenuTrigger
                accessibilityLabel="Ações do app"
                accessibilityState={{ disabled }}
                disabled={disabled}
                android_ripple={{ color: "transparent" }}
                style={{
                  height: PILL_HEIGHT,
                  width: 48,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <MaterialSymbol
                  name="add"
                  size={26}
                  color={menuOpen ? colors.primary : colors.foreground}
                />
              </MenuTrigger>
              <MenuContent align="start" side="top" width={300} inline>
                {actions.map((action) => (
                  <MenuItem
                    key={action.value}
                    accessibilityLabel={action.label}
                    icon={action.icon}
                    description={action.description}
                    onSelect={() => onAction(action.value)}
                  >
                    {action.label}
                  </MenuItem>
                ))}
              </MenuContent>
            </Menu>
            </View>
            <Animated.View style={[{ flex: 1, minWidth: 0 }, fieldStyle]}>
              <TextInput
                ref={ref}
                multiline
                value={value}
                onChangeText={onValueChange}
                onFocus={() => {
                  setMenuOpen(false);
                  onFocus?.();
                }}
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
              () => {
                setMenuOpen(false);
                onClipPress();
              },
              <MaterialSymbol
                name="attach_file"
                size={24}
                color={clipActive ? colors.primary : colors.muted}
              />,
            )}
            {iconButton(
              "Tirar foto",
              () => {
                setMenuOpen(false);
                onCameraPress();
              },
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
          onPress={handleSend}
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
});
