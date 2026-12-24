import { describe, expect, test } from "bun:test";
import { parseAssDocument, renderActiveAssCues, splitAssOverrideTags } from "../src/ass";

describe("bunkai-player v1.2.0 ASS engine", () => {
  test("splitAssOverrideTags keeps nested \\t(...) arguments intact", () => {
    const tags = splitAssOverrideTags("\\c&H00FFFFFF&\\t(0,500,2,\\fscx140\\c&H000000FF&)\\bord3");
    expect(tags).toEqual([
      "\\c&H00FFFFFF&",
      "\\t(0,500,2,\\fscx140\\c&H000000FF&)",
      "\\bord3",
    ]);
  });

  test("interpolates \\t(t1,t2,\\tags) scale, rotation, color, and alpha over time", () => {
    const ass = `[Script Info]
PlayResX: 1920
PlayResY: 1080

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Noto Sans Thai,60,&H00FFFFFF,&H0000FFFF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,2,1,2,20,20,40,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:00.00,0:00:02.00,Default,,0,0,0,,{\\c&H000000FF&\\t(0,1000,\\fscx200\\frz90\\c&H00FF0000&\\alpha&H80&)}Hello
`;
    const doc = parseAssDocument(ass);
    expect(doc.hasAnimations).toBe(true);

    const cStart = renderActiveAssCues(doc, 0.0, 1080, 1)[0];
    expect(cStart.scaleX).toBeCloseTo(1.0, 2);
    expect(cStart.rotateDeg).toBeCloseTo(0, 1);
    expect(cStart.lines[0][0].color).toBe("rgba(255, 0, 0, 1.000)");

    const cMid = renderActiveAssCues(doc, 0.5, 1080, 1)[0];
    expect(cMid.scaleX).toBeCloseTo(1.5, 2);
    expect(cMid.rotateDeg).toBeCloseTo(-45, 1);
    expect(cMid.lines[0][0].color).toContain("rgba(128, 0, 128,");
    expect(cMid.opacity).toBeCloseTo(0.75, 1);

    const cEnd = renderActiveAssCues(doc, 1.0, 1080, 1)[0];
    expect(cEnd.scaleX).toBeCloseTo(2.0, 2);
    expect(cEnd.rotateDeg).toBeCloseTo(-90, 1);
    expect(cEnd.lines[0][0].color).toContain("rgba(0, 0, 255,");
  });

  test("supports \\t(accel,\\tags) and chained \\t(...) keyframes", () => {
    const ass = `[Script Info]
PlayResX: 1920
PlayResY: 1080

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Arial,50,&H00FFFFFF,&H0000FFFF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,2,1,2,20,20,40,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:00.00,0:00:02.00,Default,,0,0,0,,{\\t(0,1000,\\fscy150)\\t(1000,2000,\\fscy100)}Pop
`;
    const doc = parseAssDocument(ass);
    expect(renderActiveAssCues(doc, 1.0, 1080, 1)[0].scaleY).toBeCloseTo(1.5, 2);
    expect(renderActiveAssCues(doc, 1.5, 1080, 1)[0].scaleY).toBeCloseTo(1.25, 2);
    expect(renderActiveAssCues(doc, 2.0, 1080, 1)[0].scaleY).toBeCloseTo(1.0, 2);
  });

  test("computes collision stacking offsets for overlapping bottom/top lines while leaving \\pos untouched", () => {
    const ass = `[Script Info]
PlayResX: 1920
PlayResY: 1080

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Noto Sans Thai,48,&H00FFFFFF,&H0000FFFF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,2,1,2,20,20,40,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:01.00,0:00:04.00,Default,,0,0,0,,Line A
Dialogue: 0,0:00:01.00,0:00:04.00,Default,,0,0,0,,Line B
Dialogue: 0,0:00:01.00,0:00:04.00,Default,,0,0,0,,{\\an8}Top 1
Dialogue: 0,0:00:01.00,0:00:04.00,Default,,0,0,0,,{\\an8}Top 2
Dialogue: 0,0:00:01.00,0:00:04.00,Default,,0,0,0,,{\\pos(400,300)}Fixed Sign
`;
    const doc = parseAssDocument(ass);
    const cues = renderActiveAssCues(doc, 2.0, 1080, 1);
    const lineA = cues.find((c) => c.textLines.join("") === "Line A")!;
    const lineB = cues.find((c) => c.textLines.join("") === "Line B")!;
    const top1 = cues.find((c) => c.textLines.join("") === "Top 1")!;
    const top2 = cues.find((c) => c.textLines.join("") === "Top 2")!;
    const sign = cues.find((c) => c.textLines.join("") === "Fixed Sign")!;

    expect(lineA.stackOffsetPx).toBe(0);
    expect(lineB.stackOffsetPx).toBeGreaterThan(40);
    expect(top1.stackOffsetPx).toBe(0);
    expect(top2.stackOffsetPx).toBeGreaterThan(40);
    expect(sign.stackOffsetPx).toBe(0);
    expect(sign.posXPct).toBeCloseTo((400 / 1920) * 100, 1);
  });
});
