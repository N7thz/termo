import type { ReactNode } from "react";
import { AbsoluteFill, interpolate, Sequence, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { LaptopFrame } from "@/components/snap-cn/laptop-frame";
import { TerminalSimulator } from "@/components/snap-cn/terminal-simulator";
import { TextReveal } from "@/components/snap-cn/text-reveal";
import { mixOklch, SnapCnUIProvider, type SnapCnTheme } from "@/lib/snap-cn-ui";

/** Tema padrão do Termo (src/tailwind.css). Um render não tem o CSS do app, então os valores vão literais. */
const termo: Partial<SnapCnTheme> = {
  background: "#0f1117",
  foreground: "#d7dce4",
  card: "#161a23",
  cardForeground: "#d7dce4",
  popover: "#161a23",
  popoverForeground: "#d7dce4",
  primary: "#7aa2ff",
  primaryForeground: "#0f1117",
  secondary: "#1d2230",
  secondaryForeground: "#d7dce4",
  muted: "#1d2230",
  mutedForeground: "#7d8597",
  accent: "#1d2230",
  accentForeground: "#d7dce4",
  border: "#252b38",
  input: "#252b38",
  ring: "#7aa2ff",
};

/** O mesmo palco que o TerminalSimulator pinta, para as cenas não trocarem de fundo. */
const STAGE = mixOklch("#0f1117", "#000", 0.35);

export interface TermoDemoProps {
  [key: string]: unknown;
  /** Print real do Termo em site/video/public (ex.: "shots/termo.png"). Sem ele, a cena do notebook sai. */
  screenshot: string | null;
}

const FADE = 10;
const INTRO = 80;
const TERMINAL = 240;
const LAPTOP = 210;
const OUTRO = 100;

export const termoDemoDuration = (p: TermoDemoProps) =>
  INTRO + TERMINAL + (p.screenshot ? LAPTOP : 0) + OUTRO;

/** Entra e sai com fade curto, para as cenas não cortarem seco. */
function Scene({ duration, children }: { duration: number; children: ReactNode }) {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [0, FADE, duration - FADE, duration], [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return <AbsoluteFill style={{ opacity }}>{children}</AbsoluteFill>;
}

export function TermoDemo({ screenshot }: TermoDemoProps) {
  const { durationInFrames } = useVideoConfig();
  let at = 0;
  const next = (d: number) => {
    const from = at;
    at += d;
    return from;
  };
  return (
    <SnapCnUIProvider theme={termo} mode="dark">
      <AbsoluteFill style={{ background: STAGE }}>
        <Sequence from={next(INTRO)} durationInFrames={INTRO}>
          <Scene duration={INTRO}>
            <TextReveal text="Conheça o Termo." fontSize={120} fontWeight={600} fontFamily="Inter" mode="dark" theme={termo} />
          </Scene>
        </Sequence>
        <Sequence from={next(TERMINAL)} durationInFrames={TERMINAL}>
          <Scene duration={TERMINAL}>
            <TerminalSimulator
              mode="dark"
              theme={termo}
              fontFamily="Inter"
              intro="*Blocos* por comando. *Claude* na aba ao lado."
              command={{ managers: ["pwsh", "cmd", "wsl"], text: "termo claude . \"revise o diff\"" }}
              lines={[
                { text: "bun run check", type: "command", delay: 0 },
                { text: "typecheck e biome...", type: "log", delay: 6 },
                { text: "✓ todos os testes passaram", type: "success", delay: 8 },
                { text: "cargo test", type: "command", delay: 10 },
                { text: "✓ test result: ok", type: "success", delay: 8 },
              ]}
            />
          </Scene>
        </Sequence>
        {screenshot ? (
          <Sequence from={next(LAPTOP)} durationInFrames={LAPTOP}>
            <Scene duration={LAPTOP}>
              <LaptopFrame
                mode="dark"
                theme={termo}
                screenSrc={staticFile(screenshot)}
                screenFit="contain"
                entrance="open"
                finale="zoom-to-screen"
                showNotch={false}
                scale={1.25}
              />
            </Scene>
          </Sequence>
        ) : null}
        <Sequence from={next(OUTRO)} durationInFrames={Math.max(1, durationInFrames - at + OUTRO)}>
          <Scene duration={OUTRO}>
            <TextReveal text="Grátis para Windows." fontSize={110} fontWeight={600} fontFamily="Inter" mode="dark" theme={termo} />
          </Scene>
        </Sequence>
      </AbsoluteFill>
    </SnapCnUIProvider>
  );
}
