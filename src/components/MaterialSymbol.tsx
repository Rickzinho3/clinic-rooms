import { Text, type ColorValue, type TextStyle } from "react-native";

/**
 * Ícones Material Symbols Rounded (Google), via fonte do pacote npm
 * @expo-google-fonts/material-symbols-rounded, carregada com expo-font
 * no layout raiz. Nenhum arquivo de fonte é commitado neste repo.
 *
 * O nome é o mesmo do site fonts.google.com/icons, em snake_case
 * (ex.: "calendar_month", "meeting_room", "swap_horiz"): a fonte usa
 * ligaduras, então o texto vira o desenho do ícone.
 *
 * Para adicionar um ícone novo à lista tipada, confira o nome exato no
 * site e acrescente aqui.
 */
export const MATERIAL_SYMBOL_NAMES = [
  "home",
  "calendar_month",
  "meeting_room",
  "swap_horiz",
  "person",
  "group",
  "admin_panel_settings",
  "schedule",
  "event_available",
  "event_busy",
  "add",
  "close",
  "check",
  "chevron_right",
  "expand_more",
  "chevron_left",
  "arrow_back",
  "filter_alt",
  "today",
  "edit",
  "mail",
  "lock",
  "visibility",
  "visibility_off",
  "logout",
  "notifications",
  "settings",
  "info",
  "warning",
  "block",
  "child_care",
  "favorite",
  "groups",
  "self_improvement",
  "door_open",
  "key",
  "refresh",
  "repeat",
  "delete",
  "check_circle",
  "event_repeat",
  "category",
  "palette",
  "person_add",
  "search",
  "cancel",
  "badge",
  "forum",
  "chat_bubble",
  "send",
  "groups_2",
  "event_note",
  "content_copy",
  "reply",
  "done",
  "done_all",
  "photo_library",
  "photo_camera",
  "image",
  "front_loader",
  "android",
  'engineering',
  "storage",
  "attach_file",
  "description",
  "picture_as_pdf",
  "download",
  "open_in_new",
  "folder_zip",
  "table_chart",
  "slideshow",
  "more_vert",
  "delete_sweep",
  "light_mode",
  "dark_mode",
  "contrast",
  "question_mark",
  "history",
  "open_in_full",
  "error",
  "schedule"
] as const;

export type MaterialSymbolName = (typeof MATERIAL_SYMBOL_NAMES)[number];

export interface MaterialSymbolProps {
  name: MaterialSymbolName;
  size?: number;
  color?: ColorValue;
  /** true usa a variante preenchida (FILL 1) da mesma fonte Rounded. */
  filled?: boolean;
  style?: TextStyle;
}

export function MaterialSymbol({
  name,
  size = 24,
  color,
  filled = false,
  style,
}: MaterialSymbolProps) {
  return (
    <Text
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        {
          fontFamily: filled
            ? "MaterialSymbolsRounded_400Regular_Filled"
            : "MaterialSymbolsRounded_400Regular",
          fontSize: size,
          lineHeight: size,
          color,
          // Garante que a ligadura do nome não seja quebrada pelo layout.
          includeFontPadding: false,
        },
        style,
      ]}
    >
      {name}
    </Text>
  );
}
