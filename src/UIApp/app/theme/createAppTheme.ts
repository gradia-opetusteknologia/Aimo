/**
 * SPDX-License-Identifier: LGPL-3.0-or-later
 * Copyright (C) 2025-2026 Atostek Oy
 *
 * This file is part of Aimo.
 *
 * Aimo is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Lesser General Public License as
 * published by the Free Software Foundation, either version 3 of the
 * License, or (at your option) any later version.
 *
 * Aimo is distributed in the hope that it will be useful, but
 * WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU
 * Lesser General Public License for more details.
 *
 * You should have received a copy of the GNU Lesser General Public
 * License along with Aimo. If not, see
 * <https://www.gnu.org/licenses/>.
 */

import {
  argbFromHex,
  hexFromArgb,
  type Scheme as M3Scheme,
  themeFromSourceColor,
} from "@material/material-color-utilities";
import type { ButtonProps } from "@mui/material/Button";
import {
  alpha,
  createTheme,
  darken,
  type SxProps,
  type Theme,
  type ThemeOptions,
} from "@mui/material/styles";
import type { TextFieldProps } from "@mui/material/TextField";
import type { CSSProperties } from "react";
import type { CustomThemeConfig } from "~/context";
import { defaultThemeTokens } from "./theme.tokens";

/** `sx`-tyyliobjekti ilman funktio- ja taulukkomuotoja, jotta tyylejä voi yhdistää levittämällä. */
export type TyyliObjekti = Exclude<
  SxProps<Theme>,
  ReadonlyArray<unknown> | ((theme: Theme) => unknown)
>;
export interface OstuChatBubbleStyles {
  base: TyyliObjekti;
  assistant: TyyliObjekti;
  user: TyyliObjekti;
}
/**
 * `data-*`-attribuutit eivät kuulu MUI:n props-tyyppeihin, mutta variantin `props`
 * verrataan komponentille annettuihin propseihin, joten niillä voi valita variantin.
 */
type DataAttribuutit = { [K in `data-${string}`]?: string };
declare module "@mui/material/styles" {
  interface BreakpointOverrides {
    xs: true;
    sm: true;
    md: true;
    lg: true;
    xl: true;
    handheld: true;
    desktop: true;
  }
}
declare module "@mui/material/styles" {
  interface Palette {
    invariants: {
      osaamista: string;
      jonkinVerran: string;
      eiTunnistettu: string;
    };
    outlineVariant: string;
    surfaceAlt: string;
    surfaceVariant: string;
    surfaceContainerHigh: string;
    secondaryContainer: string;
    onSecondaryContainer: string;
  }
  interface PaletteOptions {
    invariants?: {
      osaamista: string;
      jonkinVerran: string;
      eiTunnistettu: string;
    };
    outlineVariant?: string;
    surfaceAlt?: string;
    surfaceVariant?: string;
    surfaceContainerHigh?: string;
    secondaryContainer?: string;
    onSecondaryContainer?: string;
  }
  interface TypographyVariants {
    body: CSSProperties;
    bodyEmphasized: CSSProperties;
    mainPageTitle: CSSProperties;
    subPageTitle: CSSProperties;
  }
  interface TypographyVariantsOptions {
    body?: CSSProperties;
    bodyEmphasized?: CSSProperties;
    mainPageTitle?: CSSProperties;
    subPageTitle?: CSSProperties;
  }
  interface Theme {
    ostu: {
      chatBubble: OstuChatBubbleStyles;
    };
  }
  interface ThemeOptions {
    ostu?: {
      chatBubble?: Partial<OstuChatBubbleStyles>;
    };
  }
}
declare module "@mui/material/Typography" {
  interface TypographyPropsVariantOverrides {
    body: true;
    bodyEmphasized: true;
    mainPageTitle: true;
    subPageTitle: true;
    displayLarge?: false;
    displayMedium?: false;
    labelLarge?: false;
  }
}
type Scheme = typeof defaultThemeTokens.schemes.default;
function isHexColor(v: string): boolean {
  return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v.trim());
}
function normalizeHex(v: string): string {
  const raw = v.trim();
  if (!isHexColor(raw)) return raw;
  if (raw.length === 4) {
    const r = raw[1];
    const g = raw[2];
    const b = raw[3];
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return raw.toUpperCase();
}
function hexToRgb(hex: string): {
  r: number;
  g: number;
  b: number;
} | null {
  const h = normalizeHex(hex);
  if (!isHexColor(h) || h.length !== 7) return null;
  const r = Number.parseInt(h.slice(1, 3), 16);
  const g = Number.parseInt(h.slice(3, 5), 16);
  const b = Number.parseInt(h.slice(5, 7), 16);
  return { r, g, b };
}
function relativeLuminance(hex: string): number | null {
  const rgb = hexToRgb(hex);
  if (!rgb) return null;
  const toLin = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const R = toLin(rgb.r);
  const G = toLin(rgb.g);
  const B = toLin(rgb.b);
  return 0.2126 * R + 0.7152 * G + 0.0722 * B;
}
type ColorMode = "light" | "dark";
function pickModeFromPageBackground(pageBackground: string | undefined): ColorMode {
  const v = (pageBackground ?? "").trim().toLowerCase();
  if (v === "light") return "light";
  if (v === "dark") return "dark";
  if (isHexColor(v)) {
    const lum = relativeLuminance(v);
    if (typeof lum === "number") return lum < 0.5 ? "dark" : "light";
  }
  return "light";
}
function schemeFromM3Seed(seedHex: string, mode: ColorMode): Scheme {
  const m3 = themeFromSourceColor(argbFromHex(normalizeHex(seedHex)));
  const s = mode === "dark" ? m3.schemes.dark : m3.schemes.light;
  const get = (k: keyof ReturnType<M3Scheme["toJSON"]>) => hexFromArgb(s[k]);
  const primaryTones = m3.palettes.primary;
  const secondaryTones = m3.palettes.secondary;
  const tertiaryTones = m3.palettes.tertiary;
  const neutralTones = m3.palettes.neutral;
  const neutralHex = (tone: number) => hexFromArgb(neutralTones.tone(tone));
  const fixed = (tones: typeof primaryTones) => ({
    fixed: hexFromArgb(tones.tone(90)),
    fixedDim: hexFromArgb(tones.tone(80)),
    onFixed: hexFromArgb(tones.tone(10)),
    onFixedVariant: hexFromArgb(tones.tone(30)),
  });
  const pf = fixed(primaryTones);
  const sf = fixed(secondaryTones);
  const tf = fixed(tertiaryTones);
  const surfaceTone = (
    role: "dim" | "bright" | "lowest" | "low" | "container" | "high" | "highest",
  ) => {
    if (mode === "dark") {
      switch (role) {
        case "dim":
          return 6;
        case "bright":
          return 24;
        case "lowest":
          return 4;
        case "low":
          return 10;
        case "container":
          return 12;
        case "high":
          return 17;
        case "highest":
          return 22;
      }
    }
    switch (role) {
      case "dim":
        return 87;
      case "bright":
        return 98;
      case "lowest":
        return 100;
      case "low":
        return 96;
      case "container":
        return 94;
      case "high":
        return 92;
      case "highest":
        return 90;
    }
  };
  return {
    primary: get("primary"),
    surfaceTint: get("primary"),
    onPrimary: get("onPrimary"),
    primaryContainer: get("primaryContainer"),
    onPrimaryContainer: get("onPrimaryContainer"),
    secondary: get("secondary"),
    onSecondary: get("onSecondary"),
    secondaryContainer: get("secondaryContainer"),
    onSecondaryContainer: get("onSecondaryContainer"),
    tertiary: get("tertiary"),
    onTertiary: get("onTertiary"),
    tertiaryContainer: get("tertiaryContainer"),
    onTertiaryContainer: get("onTertiaryContainer"),
    error: get("error"),
    onError: get("onError"),
    errorContainer: get("errorContainer"),
    onErrorContainer: get("onErrorContainer"),
    background: get("background"),
    onBackground: get("onBackground"),
    surface: get("surface"),
    onSurface: get("onSurface"),
    surfaceVariant: get("surfaceVariant"),
    onSurfaceVariant: get("onSurfaceVariant"),
    outline: get("outline"),
    outlineVariant: get("outlineVariant"),
    shadow: get("shadow"),
    scrim: get("scrim"),
    inverseSurface: get("inverseSurface"),
    inverseOnSurface: get("inverseOnSurface"),
    inversePrimary: get("inversePrimary"),
    primaryFixed: pf.fixed,
    onPrimaryFixed: pf.onFixed,
    primaryFixedDim: pf.fixedDim,
    onPrimaryFixedVariant: pf.onFixedVariant,
    secondaryFixed: sf.fixed,
    onSecondaryFixed: sf.onFixed,
    secondaryFixedDim: sf.fixedDim,
    onSecondaryFixedVariant: sf.onFixedVariant,
    tertiaryFixed: tf.fixed,
    onTertiaryFixed: tf.onFixed,
    tertiaryFixedDim: tf.fixedDim,
    onTertiaryFixedVariant: tf.onFixedVariant,
    surfaceDim: neutralHex(surfaceTone("dim")),
    surfaceBright: neutralHex(surfaceTone("bright")),
    surfaceContainerLowest: neutralHex(surfaceTone("lowest")),
    surfaceContainerLow: neutralHex(surfaceTone("low")),
    surfaceContainer: neutralHex(surfaceTone("container")),
    surfaceContainerHigh: neutralHex(surfaceTone("high")),
    surfaceContainerHighest: neutralHex(surfaceTone("highest")),
  };
}
function schemeToThemeOptions(
  scheme: Scheme,
  themeConfig?: CustomThemeConfig | null,
): ThemeOptions {
  const primaryMain = scheme.primary;
  const primaryHover = darken(primaryMain, 0.08);
  const primaryOutlinedHoverBg = alpha(primaryMain, 0.08);
  const dotFilled =
    themeConfig?.topBarBackgroundColor && isHexColor(themeConfig.topBarBackgroundColor)
      ? themeConfig.topBarBackgroundColor
      : scheme.primary;
  const chatBubbleRoundRadius = "1.25rem";
  const chatBubbleTightRadius = "0.5rem";
  const chatBubbleBase = {
    px: 2,
    py: 1.5,
    maxWidth: { handheld: "80%", desktop: "60%" },
    "& .MuiTypography-root": { fontWeight: "400 !important" },
  };
  const assistantBubble = {
    ...chatBubbleBase,
    backgroundColor: scheme.surfaceVariant,
    color: scheme.onSurfaceVariant,
    borderTopLeftRadius: chatBubbleRoundRadius,
    borderTopRightRadius: chatBubbleRoundRadius,
    borderBottomRightRadius: chatBubbleRoundRadius,
    borderBottomLeftRadius: chatBubbleTightRadius,
  };
  const userBubble = {
    ...chatBubbleBase,
    backgroundColor: scheme.secondary,
    color: scheme.onSecondary,
    borderTopLeftRadius: chatBubbleRoundRadius,
    borderTopRightRadius: chatBubbleRoundRadius,
    borderBottomLeftRadius: chatBubbleRoundRadius,
    borderBottomRightRadius: chatBubbleTightRadius,
  };
  return {
    breakpoints: {
      values: {
        xs: 0,
        sm: 600,
        md: 900,
        lg: 1200,
        xl: 1536,
        handheld: 0,
        desktop: 1024,
      },
    },
    palette: {
      mode:
        scheme.background && pickModeFromPageBackground(scheme.background) === "dark"
          ? "dark"
          : "light",
      primary: { main: scheme.primary, contrastText: scheme.onPrimary },
      secondary: {
        main: scheme.secondary,
        contrastText: scheme.onSecondary,
      },
      error: { main: scheme.error, contrastText: scheme.onError },
      // Ilman tätä `severity="info"` putoaisi MUI:n omaan oletusväriin
      // (#0288d1), joka ei ole mistään teeman tokenista johdettu eikä seuraa
      // tenant-kohtaista väritystä. `main` otetaan `secondary`:stä eikä
      // `secondaryContainer`:ista, koska sitä käytetään ikoniin ja
      // outlined-variantin reunaan — säiliöväri olisi niissä lähes näkymätön.
      // Täyttövärit tulevat säiliötokeneista MuiAlert-overridessa alempana.
      info: { main: scheme.secondary, contrastText: scheme.onSecondary },
      background: {
        default: scheme.background,
        paper: scheme.background,
      },
      text: {
        primary: scheme.onSurface,
        secondary: scheme.onSurfaceVariant,
      },
      divider: scheme.outline,
      outlineVariant: scheme.outlineVariant,
      surfaceAlt: scheme.surface,
      surfaceVariant: scheme.surfaceVariant,
      surfaceContainerHigh: scheme.surfaceContainerHigh,
      secondaryContainer: scheme.secondaryContainer,
      onSecondaryContainer: scheme.onSecondaryContainer,
      action: { hoverOpacity: 0.08 },
      invariants: {
        osaamista: dotFilled,
        jonkinVerran: dotFilled,
        eiTunnistettu: dotFilled,
      },
    },
    shape: { borderRadius: 12 },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          body: {
            backgroundColor: scheme.background,
            color: scheme.onSurface,
          },
        },
      },
      MuiTypography: {
        defaultProps: {
          // Custom-variantit eiv\u00e4t saa oletuselementti\u00e4 MUI:n defaultVariantMapping:sta,
          // joten ne renderoituvat <span>-elementiksi (inline). Pakotetaan blokki-tageiksi.
          variantMapping: {
            body: "p",
            bodyEmphasized: "p",
            mainPageTitle: "h1",
            subPageTitle: "h2",
          },
        },
      },
      MuiFormLabel: {
        styleOverrides: {
          root: {
            color: scheme.onBackground,
          },
        },
      },
      MuiButton: {
        styleOverrides: {
          root: {
            textTransform: "none",
            fontSize: "1rem",
            fontWeight: 300,
            lineHeight: "1.5rem",
            letterSpacing: "0.1px",
            "@media (min-width: 1200px)": {
              fontSize: "1.25rem",
              lineHeight: "1.75rem",
            },
          },
          sizeLarge: {
            minWidth: 0,
            height: "3.0rem",
            borderRadius: 50,
            paddingInline: "1.5rem",
            "@media (min-width: 1200px)": {
              height: "5.0rem",
              paddingInline: "2.5rem",
            },
          },
          sizeSmall: {
            fontSize: "0.75rem",
            lineHeight: "1rem",
            letterSpacing: "0.4px",
            fontWeight: 400,
            padding: "4px 8px",
            "& .MuiSvgIcon-root": {
              fontSize: "1rem",
            },
            "@media (min-width: 1200px)": {
              fontSize: "0.875rem",
              lineHeight: "1.25rem",
            },
          },
          sizeMedium: {
            "& .MuiSvgIcon-root": {
              fontSize: "1.5rem",
            },
            "@media (min-width: 1200px)": {
              "& .MuiSvgIcon-root": {
                fontSize: "1.75rem",
              },
            },
          },
          text: {
            "&:hover": {
              backgroundColor: "transparent",
            },
          },
          containedPrimary: {
            "&:hover": {
              backgroundColor: primaryHover,
            },
            backgroundColor: primaryMain,
            color: scheme.onPrimary,
          },
          outlinedPrimary: {
            "&:hover": {
              backgroundColor: primaryOutlinedHoverBg,
              borderColor: primaryMain,
            },
          },
          textPrimary: {
            "&:hover": {
              backgroundColor: primaryOutlinedHoverBg,
            },
          },
        },
        variants: [
          {
            props: { variant: "text", "data-nav": "previous" } as Partial<ButtonProps> &
              DataAttribuutit,
            style: {
              color: primaryMain,
              boxShadow: "none",
              minWidth: 0,
            },
          },
          {
            props: { variant: "text", "data-ostu": "topbar" } as Partial<ButtonProps> &
              DataAttribuutit,
            style: {
              minWidth: 0,
              paddingInline: "0.5rem",
              fontSize: "0.75rem",
              "@media (min-width: 1200px)": {
                fontSize: "1rem",
              },
              "&:hover": {
                backgroundColor: "transparent",
              },
              "&:focus-visible": {
                outline: `2px solid currentColor`,
                outlineOffset: "2px",
                borderRadius: "4px",
              },
            },
          },
        ],
      },
      MuiTextField: {
        variants: [
          {
            props: { "data-ostu": "chat-input" } as Partial<TextFieldProps> & DataAttribuutit,
            style: ({ theme }) => ({
              "& .MuiOutlinedInput-root": {
                backgroundColor: theme.palette.background.paper,
                borderRadius: 0.5,
                "& fieldset": {
                  borderColor: theme.palette.divider,
                  borderWidth: "1px",
                },
                "&:hover fieldset": {
                  borderColor: theme.palette.text.primary,
                },
                "&.Mui-focused fieldset": {
                  borderColor: theme.palette.primary.main,
                  borderWidth: "2px",
                },
              },
              "& .MuiInputBase-input": {
                paddingTop: theme.spacing(2),
                paddingBottom: theme.spacing(2),
                "&::placeholder": {
                  color: theme.palette.text.secondary,
                  opacity: 1,
                },
              },
              "& .MuiInputBase-inputMultiline": {
                paddingTop: 0,
                paddingBottom: 0,
                overflow: "auto",
                maxHeight: "9.5rem",
              },
            }),
          },
        ],
      },
      // MUI laskee `standard`-variantin täyttövärit `palette[severity].main`:sta
      // lighten/darken-matematiikalla. Lopputulos ei vastaa Material 3:n
      // säiliöpareja, joten info-huomautukset maalataan suoraan teeman omilla
      // `secondaryContainer`-tokeneilla. Muut severityt jätetään MUI:n laskennan
      // varaan, koska niille ei ole vastaavaa tokenparia.
      MuiAlert: {
        styleOverrides: {
          standardInfo: {
            backgroundColor: scheme.secondaryContainer,
            color: scheme.onSecondaryContainer,
            // Ikoni ja sulkupainike saavat MUI:lta oman severity-värinsä, joka
            // riitelisi säiliön tekstivärin kanssa.
            "& .MuiAlert-icon, & .MuiAlert-action": {
              color: "inherit",
            },
          },
        },
      },
    },
    ostu: {
      chatBubble: {
        base: chatBubbleBase,
        assistant: assistantBubble,
        user: userBubble,
      },
    },
    typography: {
      htmlFontSize: 16,
      fontFamily:
        '"Roboto Variable", Roboto, system-ui, -apple-system, "Segoe UI", Arial, sans-serif',
      h1: {
        fontSize: "2.8125rem",
        fontWeight: 400,
        lineHeight: "3.25rem",
        letterSpacing: "0px",
      },
      h2: {
        fontSize: "1.75rem",
        fontWeight: 400,
        lineHeight: "2.25rem",
        letterSpacing: "0px",
      },
      h3: {
        fontSize: "1.375rem",
        fontWeight: 400,
        lineHeight: "1.75rem",
        letterSpacing: "0px",
      },
      h4: {
        fontSize: "0.875rem",
        fontWeight: 500,
        lineHeight: "1.25rem",
        letterSpacing: "0.1px",
      },
      h5: {
        fontSize: "0.75rem",
        fontWeight: 500,
        lineHeight: "1rem",
        letterSpacing: "0.5px",
      },
      h6: {
        fontSize: "0.75rem",
        fontWeight: 400,
        lineHeight: "1rem",
        letterSpacing: "0.4px",
      },
      mainPageTitle: {
        fontSize: "2.8125rem",
        fontWeight: 400,
        lineHeight: "3.25rem",
        letterSpacing: "0px",
      },
      subPageTitle: {
        fontSize: "2.8125rem",
        fontWeight: 400,
        lineHeight: "3.25rem",
        letterSpacing: "0px",
      },
      body: {
        fontSize: "1rem",
        fontWeight: 400,
        lineHeight: "1.5rem",
        letterSpacing: "0.5px",
      },
      // M3 body-large / emphasized (Figma "Static/Body Large/Weight-emphasized"):
      // 16 px / Roboto Medium 500 / 24 px lineHeight / 0.5 px tracking.
      bodyEmphasized: {
        fontSize: "1rem",
        fontWeight: 500,
        lineHeight: "1.5rem",
        letterSpacing: "0.5px",
      },
    },
  };
}
export type SchemeKey = keyof typeof defaultThemeTokens.schemes;
export function getAvailableSchemes(): SchemeKey[] {
  return Object.keys(defaultThemeTokens.schemes) as SchemeKey[];
}
export function resolveThemeScheme(options?: {
  schemeKey?: SchemeKey;
  themeConfig?: CustomThemeConfig | null;
}): Scheme {
  const themeConfig = options?.themeConfig ?? null;
  if (themeConfig?.topBarBackgroundColor && isHexColor(themeConfig.topBarBackgroundColor)) {
    const mode = pickModeFromPageBackground(themeConfig.pageBackground);
    let scheme = schemeFromM3Seed(themeConfig.topBarBackgroundColor, mode);
    if (themeConfig.pageBackground && isHexColor(themeConfig.pageBackground)) {
      const bg = normalizeHex(themeConfig.pageBackground);
      scheme = { ...scheme, background: bg };
    }
    if (themeConfig.primaryColor && isHexColor(themeConfig.primaryColor)) {
      scheme = { ...scheme, primary: normalizeHex(themeConfig.primaryColor) };
    }
    return scheme;
  }
  return options?.schemeKey
    ? defaultThemeTokens.schemes[options.schemeKey]
    : defaultThemeTokens.schemes.default;
}
export const PIN_THRESHOLD_QUERY = "(max-height: 500px)";
export function createAppTheme(options?: {
  schemeKey?: SchemeKey;
  themeConfig?: CustomThemeConfig | null;
  override?: ThemeOptions;
}) {
  const scheme = resolveThemeScheme({
    schemeKey: options?.schemeKey,
    themeConfig: options?.themeConfig,
  });
  const base = schemeToThemeOptions(scheme, options?.themeConfig);
  return createTheme({ ...base, ...options?.override });
}
