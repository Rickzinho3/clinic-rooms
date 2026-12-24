import { type ReactNode } from "react";
import { Pressable, type PressableProps, type ViewStyle } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { useReducedMotionPreference } from "../hooks/use-reduced-motion";
import { SPRING_PRESS } from "../styles/motion";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * Press feedback padrão (1.22.0): escala curta com SPRING_PRESS no
 * press-in, volta no press-out — o mesmo spring dos botões do
 * projeto, em vez de opacity seca que salta entre estados.
 * Linhas largas usam scaleTo maior (0.985) pra não encolher demais;
 * reduced motion mantém só a opacity.
 */
export function PressableScale({
  scaleTo = 0.97,
  style,
  onPressIn,
  onPressOut,
  children,
  ...props
}: Omit<PressableProps, "style" | "children"> & {
  scaleTo?: number;
  style?: ViewStyle;
  children: ReactNode;
}) {
  const reduce = useReducedMotionPreference();
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);

  const animated = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  return (
    <AnimatedPressable
      {...props}
      style={[style, animated]}
      onPressIn={(event) => {
        if (!reduce) scale.value = withSpring(scaleTo, SPRING_PRESS);
        opacity.value = withSpring(0.85, SPRING_PRESS);
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        scale.value = withSpring(1, SPRING_PRESS);
        opacity.value = withSpring(1, SPRING_PRESS);
        onPressOut?.(event);
      }}
    >
      {children}
    </AnimatedPressable>
  );
}
