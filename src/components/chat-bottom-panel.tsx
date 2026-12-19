import {
  forwardRef,
  memo,
  type ReactNode,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { Keyboard, View } from "react-native";
import {
  useKeyboardHandler,
  useReanimatedKeyboardAnimation,
} from "react-native-keyboard-controller";
import {
  type SharedValue,
  useAnimatedReaction,
  useSharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import { BottomSheet } from "./bottom-sheet";

/**
 * Painel inferior do chat (1.19.0): folha do clip + teclado num
 * componente isolado, fora da tela gigante da conversa.
 *
 * Modelo (o do WhatsApp, confirmado pelo Henrique no aparelho):
 * a folha mora montada ATRÁS do teclado, no tamanho exato dele.
 * Tocar no clip só dispensa o teclado e a folha é revelada pela
 * animação do sistema; tocar no campo/clip de novo foca e o
 * teclado cobre a folha. O input fica parado na troca.
 *
 * O que a 1.18.0 ainda errava: ao abrir o teclado a folha subia
 * primeiro (espaço reservado de uma vez, antes dele) e ao fechar
 * ela descia por último (o Android só avisa no fim). Agora quem
 * manda é o progresso nativo do teclado
 * (react-native-keyboard-controller, WindowInsetsAnimation):
 * altura/progresso quadro a quadro na thread de UI.
 *
 * Geometria constante (1.19.1): o painel é camada absoluta fora
 * do fluxo e nada muda de altura no começo/fim. `shift` descansa
 * em `lift` (altura do teclado acima do rodapé) com tudo fechado
 * e em 0 com teclado/folha abertos; a lista estendida/recortada e
 * o composer seguem esse valor por transform, sem vazio no topo
 * nem salto de layout quando a folha termina de fechar.
 */

export type ChatBottomPanelMode = "closed" | "keyboard" | "sheet";

export interface ChatBottomPanelHandle {
  /** Campo focado: folha atrás do teclado que sobe (ou ele cobre ela). */
  coverWithKeyboard: () => boolean;
  /** Clip: revela a folha / volta o teclado / abre sem teclado. */
  toggleClip: () => void;
  /** Fecha de vez (câmera, documento, foto escolhida, sair). */
  close: () => void;
  mode: () => ChatBottomPanelMode;
}

// Fases do deslocamento da conversa+composer (`shift`):
// 0 fechado · 1 teclado subindo/descendo com a folha atrás dele
// (topo da folha colado no topo do teclado) · 2 teclado cobrindo
// a folha revelada (input parado) · 3 folha (abrindo, revelada,
// expandida ou fechando: shift segue a altura visível dela).
const PHASE_CLOSED = 0;
const PHASE_KEYBOARD_BEHIND = 1;
const PHASE_KEYBOARD_OVER = 2;
const PHASE_SHEET = 3;

interface Props {
  /** Deslocamento da conversa+composer, escrito aqui, lido lá. */
  shift: SharedValue<number>;
  bottomInset: number;
  windowHeight: number;
  /** Altura conhecida do teclado (persistida), sem o inset inferior. */
  keyboardHeight: number;
  /** Encolhimento da janela com o teclado (Expo Go); 0 no APK. */
  keyboardShrink: number;
  /** Teclado flutuante/dividido: a premissa da folha atrás quebra. */
  floatingKeyboardRef: { current: boolean };
  sheetBackground: string;
  onModeChange: (mode: ChatBottomPanelMode) => void;
  /** Aquecer a galeria sem pedir permissão (folha atrás do teclado). */
  onWarmGallery: () => void;
  /** Folha revelada/aberta: carregar a galeria pedindo permissão. */
  onRevealGallery: () => void;
  onFocusInput: () => void;
  onBlurInput: () => void;
  /** Conteúdo da folha (galeria), já memoizado por quem chama. */
  children: ReactNode;
}

export const ChatBottomPanel = memo(
  forwardRef<ChatBottomPanelHandle, Props>(function ChatBottomPanel(
    {
      shift,
      bottomInset,
      windowHeight,
      keyboardHeight,
      keyboardShrink,
      floatingKeyboardRef,
      sheetBackground,
      onModeChange,
      onWarmGallery,
      onRevealGallery,
      onFocusInput,
      onBlurInput,
      children,
    },
    ref,
  ) {
    const [mode, setMode] = useState<ChatBottomPanelMode>("closed");
    const modeRef = useRef<ChatBottomPanelMode>("closed");
    const [present, setPresent] = useState(false);
    const presentRef = useRef(false);
    // Grade monta um instante depois da casca atrás do teclado, pra
    // não competir com a animação dele; depois fica montada
    // (keepMounted) e reabrir não reconstrói a galeria.
    const [galleryReady, setGalleryReady] = useState(false);
    const galleryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
      null,
    );
    // Folha revelada a partir do teclado: arrastar pra baixo
    // devolve o teclado por cima em vez de fechar tudo.
    const cameFromKeyboardRef = useRef(false);
    // Intenção: o teclado está descendo porque tocou no clip.
    const revealIntentRef = useRef(false);
    const [instant, setInstant] = useState(false);
    const instantTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
      null,
    );

    const phase = useSharedValue(PHASE_CLOSED);
    const sheetVisible = useSharedValue(0);
    const coveredOffset = useSharedValue(0);
    // Progresso nativo do teclado: height negativo quando aberto
    // (convenção da biblioteca), quadro a quadro na thread de UI.
    const { height: keyboardProgressHeight } =
      useReanimatedKeyboardAnimation();

    // Espaço reservado: altura exata do teclado + inset inferior,
    // descontando o encolhimento da janela no Expo Go.
    const reserved = Math.max(
      1,
      bottomInset + keyboardHeight - keyboardShrink,
    );
    const reservedShared = useSharedValue(reserved);
    reservedShared.value = reserved;

    const setModeBoth = useCallback(
      (next: ChatBottomPanelMode) => {
        modeRef.current = next;
        setMode(next);
        onModeChange(next);
      },
      [onModeChange],
    );
    // Presença só controla visibilidade/toque da camada absoluta;
    // nunca layout (geometria constante).
    const setPresentBoth = useCallback((next: boolean) => {
      presentRef.current = next;
      setPresent(next);
    }, []);

    // shift + offset da folha, derivados na thread de UI:
    // - teclado com folha atrás: a conversa desce o que falta pro
    //   teclado chegar, e o topo da folha cola no topo dele —
    //   ela nunca aparece antes nem fica pra trás;
    // - teclado cobrindo a folha revelada: input parado;
    // - folha: a conversa segue a altura visível dela.
    useAnimatedReaction(
      () => ({
        phase: phase.value,
        reserved: reservedShared.value,
        inset: bottomInset,
        keyboard: Math.max(0, -keyboardProgressHeight.value),
        sheet: sheetVisible.value,
      }),
      (current) => {
        // lift: quanto o teclado/folha ocupa acima do rodapé da
        // conversa (a folha se estende pelo inset inferior).
        const lift = Math.max(0, current.reserved - current.inset);
        if (current.phase === PHASE_KEYBOARD_BEHIND) {
          const missing = Math.max(
            0,
            Math.min(lift, lift - current.keyboard),
          );
          shift.value = missing;
          coveredOffset.value = missing;
        } else if (current.phase === PHASE_KEYBOARD_OVER) {
          shift.value = 0;
          coveredOffset.value = 0;
        } else if (current.phase === PHASE_SHEET) {
          shift.value = Math.max(
            0,
            Math.min(lift, current.reserved - current.sheet),
          );
          coveredOffset.value = 0;
        } else {
          // Fechado descansa em lift: é a posição final da lista
          // estendida, sem salto quando a folha some.
          shift.value = lift;
          coveredOffset.value = 0;
        }
      },
      [bottomInset],
    );

    const armGallery = useCallback(() => {
      if (galleryTimerRef.current) clearTimeout(galleryTimerRef.current);
      galleryTimerRef.current = setTimeout(() => setGalleryReady(true), 400);
    }, []);

    const armInstant = useCallback(() => {
      setInstant(true);
      if (instantTimerRef.current) clearTimeout(instantTimerRef.current);
      instantTimerRef.current = setTimeout(() => setInstant(false), 400);
    }, []);

    const coverWithKeyboard = useCallback((): boolean => {
      if (floatingKeyboardRef.current) return false;
      if (modeRef.current === "closed") {
        armInstant();
        setPresentBoth(true);
        if (!galleryReady) armGallery();
        onWarmGallery();
        phase.value = PHASE_KEYBOARD_BEHIND;
      } else if (modeRef.current === "sheet") {
        // Teclado volta cobrindo a folha revelada, input parado.
        phase.value = PHASE_KEYBOARD_OVER;
      }
      setModeBoth("keyboard");
      return true;
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [armGallery, armInstant, galleryReady, onWarmGallery, setModeBoth, setPresentBoth]);

    const revealSheet = useCallback(() => {
      cameFromKeyboardRef.current = true;
      revealIntentRef.current = true;
      setGalleryReady(true);
      phase.value = PHASE_SHEET;
      setModeBoth("sheet");
      onBlurInput();
      Keyboard.dismiss();
      onRevealGallery();
    }, [onBlurInput, onRevealGallery, phase, setModeBoth]);

    const restoreKeyboard = useCallback(() => {
      phase.value = PHASE_KEYBOARD_OVER;
      setModeBoth("keyboard");
      onFocusInput();
    }, [onFocusInput, phase, setModeBoth]);

    const openSheet = useCallback(() => {
      cameFromKeyboardRef.current = false;
      revealIntentRef.current = false;
      setPresentBoth(true);
      setGalleryReady(true);
      phase.value = PHASE_SHEET;
      setModeBoth("sheet");
      onBlurInput();
      Keyboard.dismiss();
      onRevealGallery();
    }, [onBlurInput, onRevealGallery, phase, setModeBoth, setPresentBoth]);

    const close = useCallback(() => {
      const current = modeRef.current;
      revealIntentRef.current = false;
      cameFromKeyboardRef.current = false;
      if (current === "closed") return;
      if (current === "keyboard") {
        // Coberta pelo teclado: some na hora e dispensa ele — ela
        // estava invisível mesmo. A galeria fica montada escondida.
        phase.value = PHASE_CLOSED;
        setModeBoth("closed");
        setPresentBoth(false);
        onBlurInput();
        Keyboard.dismiss();
        return;
      }
      // Revelada: desce animada e a conversa desce junto por
      // transform (shift segue a altura visível até descansar em
      // lift). O onClosed só esconde a camada, sem mudar layout.
      setInstant(false);
      setModeBoth("closed");
    }, [onBlurInput, phase, setModeBoth, setPresentBoth]);

    useImperativeHandle(
      ref,
      () => ({
        coverWithKeyboard,
        toggleClip: () => {
          const current = modeRef.current;
          if (current === "keyboard") revealSheet();
          else if (current === "sheet") restoreKeyboard();
          else openSheet();
        },
        close,
        mode: () => modeRef.current,
      }),
      [close, coverWithKeyboard, openSheet, restoreKeyboard, revealSheet],
    );

    // Fechamento externo do teclado (voltar/gesto): o onStart traz
    // o destino, então a folha já entra na fase "atrás" no primeiro
    // frame e desce colada no teclado, sem ser revelada. Sem
    // intenção de revelar, no fim fecha tudo e solta o espaço.
    const onKeyboardDestination = useCallback(
      (willOpen: boolean) => {
        if (willOpen) {
          if (modeRef.current === "sheet") {
            phase.value = PHASE_KEYBOARD_OVER;
            setModeBoth("keyboard");
          }
          return;
        }
        if (revealIntentRef.current) {
          revealIntentRef.current = false;
          return;
        }
        if (modeRef.current === "keyboard") {
          phase.value = PHASE_KEYBOARD_BEHIND;
        }
      },
      [phase, setModeBoth],
    );
    const onKeyboardSettledClosed = useCallback(() => {
      if (modeRef.current !== "keyboard") return;
      cameFromKeyboardRef.current = false;
      phase.value = PHASE_CLOSED;
      setModeBoth("closed");
      setPresentBoth(false);
      onBlurInput();
    }, [onBlurInput, phase, setModeBoth, setPresentBoth]);

    useKeyboardHandler(
      {
        onStart: (event) => {
          "worklet";
          scheduleOnRN(onKeyboardDestination, event.progress === 1);
        },
        onEnd: (event) => {
          "worklet";
          if (event.progress === 0) scheduleOnRN(onKeyboardSettledClosed);
        },
      },
      [onKeyboardDestination, onKeyboardSettledClosed],
    );

    useEffect(
      () => () => {
        if (galleryTimerRef.current) clearTimeout(galleryTimerRef.current);
        if (instantTimerRef.current) clearTimeout(instantTimerRef.current);
      },
      [],
    );

    return (
      <View
        pointerEvents={present ? "auto" : "none"}
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: -bottomInset,
          height: 0,
          zIndex: 30,
          elevation: 30,
          opacity: present ? 1 : 0,
        }}
      >
        <BottomSheet
          embedded
          keepMounted
          covered={mode === "keyboard"}
          visibleHeight={sheetVisible}
          coveredOffset={coveredOffset}
          disableAnimation={instant}
          bottomInset={bottomInset}
          snapPoints={[
            reserved,
            // Arrastar pra cima preenche a tela por cima do input
            // parado; só aí a galeria rola.
            Math.max(
              bottomInset + keyboardHeight + 160,
              windowHeight - 56,
            ),
          ]}
          style={{
            borderTopLeftRadius: 32,
            borderTopRightRadius: 32,
            borderBottomLeftRadius: 0,
            borderBottomRightRadius: 0,
            borderLeftWidth: 0,
            borderRightWidth: 0,
            overflow: "hidden",
            backgroundColor: sheetBackground,
          }}
          open={mode !== "closed"}
          onClose={close}
          onDismissStart={() => {
            if (cameFromKeyboardRef.current) restoreKeyboard();
          }}
          onClosed={() => {
            if (modeRef.current === "closed") {
              phase.value = PHASE_CLOSED;
              setPresentBoth(false);
            }
          }}
        >
          {galleryReady ? children : null}
        </BottomSheet>
      </View>
    );
  }),
);
