import "./index.css";
import { Composition } from "remotion";
import { TermoDemo, termoDemoDuration, type TermoDemoProps } from "./TermoDemo";

const defaultProps: TermoDemoProps = { screenshot: "shots/termo.png" };

export const RemotionRoot = () => (
  <Composition
    id="TermoDemo"
    component={TermoDemo}
    fps={30}
    width={1920}
    height={1080}
    durationInFrames={termoDemoDuration(defaultProps)}
    defaultProps={defaultProps}
    calculateMetadata={({ props }) => ({ durationInFrames: termoDemoDuration(props) })}
  />
);
