import { Text } from "react-native";

/**
 * Nome em gradiente índigo → rosé, letra a letra (sem biblioteca nova).
 * Usado só na linha do cargo Desenvolvedor na lista de profissionais.
 */
const FROM = [0x63, 0x66, 0xf1]; // indigo-500
const TO = [0xf4, 0x3f, 0x5e]; // rose-500

function colorAt(t: number): string {
  const [r, g, b] = FROM.map((from, i) =>
    Math.round(from + (TO[i] - from) * t),
  );
  return `rgb(${r}, ${g}, ${b})`;
}

export function GradientName({
  name,
  suffix,
  className = "text-base",
}: {
  name: string;
  /** Trecho fora do gradiente (ex.: " (você)"). */
  suffix?: string;
  /** Tamanho/peso do nome (padrão: linha da lista de profissionais). */
  className?: string;
}) {
  const chars = [...name];
  return (
    <Text className={className} numberOfLines={1}>
      {chars.map((char, index) => (
        <Text
          key={index}
          style={{
            color: colorAt(chars.length > 1 ? index / (chars.length - 1) : 0),
          }}
        >
          {char}
        </Text>
      ))}
      {suffix ? <Text className="text-muted">{suffix}</Text> : null}
    </Text>
  );
}
