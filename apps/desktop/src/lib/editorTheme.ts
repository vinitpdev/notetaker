import { darkDefaultTheme, type Theme } from "@blocknote/mantine";

/** Award-app dark editor theme — Craft-class quiet luxury. */
export const craftDarkTheme = {
  colors: {
    editor: {
      text: "#f3f0ea",
      background: "#141416",
    },
    menu: {
      text: "#f3f0ea",
      background: "#25232b",
    },
    tooltip: {
      text: "#f3f0ea",
      background: "#2e2b35",
    },
    hovered: {
      text: "#f3f0ea",
      background: "#2e2b35",
    },
    selected: {
      text: "#1a1820",
      background: "#e8a87c",
    },
    disabled: {
      text: "#6e6874",
      background: "#1e1c22",
    },
    shadow: "#00000059",
    border: "#ffffff14",
    sideMenu: "#6e6874",
    highlights: darkDefaultTheme.colors!.highlights,
  },
  borderRadius: 10,
  fontFamily: '"Instrument Sans", ui-sans-serif, system-ui, sans-serif',
} satisfies Theme;
