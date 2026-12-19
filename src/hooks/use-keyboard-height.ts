import { useEffect, useState } from "react";
import { Keyboard, Platform } from "react-native";

/**
 * Altura reportada do teclado (0 fechado). No Android é
 * ime − systemBars (o teclado acima da barra de navegação), a mesma
 * conta que o chat usa desde a 1.11.9 — nunca screenY, que com
 * adjustResize não é o topo do teclado. Quem usa decide o quanto
 * levantar, descontando encolhimento da janela quando houver.
 */
export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);

  useEffect(() => {
    const ios = Platform.OS === "ios";
    const show = Keyboard.addListener(
      ios ? "keyboardWillShow" : "keyboardDidShow",
      (event) => setHeight(event.endCoordinates.height),
    );
    const hide = Keyboard.addListener(
      ios ? "keyboardWillHide" : "keyboardDidHide",
      () => setHeight(0),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  return height;
}
