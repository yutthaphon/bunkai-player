import { describe, expect, test } from "bun:test";
import {
  inferMediaMimeType,
  isDirectVideoUrl,
  parseChaptersVtt,
  parseTimeRangeAttr,
} from "../src/direct";

describe("bunkai-player v1.3.0 Direct Video helpers", () => {
  test("isDirectVideoUrl classifies video, HLS, stealth, blob, and explicit overrides", () => {
    expect(isDirectVideoUrl("https://cdn.example.com/ep01.mp4")).toBe(true);
    expect(isDirectVideoUrl("https://cdn.example.com/ep01.mp4?token=abc#t=10")).toBe(true);
    expect(isDirectVideoUrl("https://cdn.example.com/clip.webm")).toBe(true);
    expect(isDirectVideoUrl("https://cdn.example.com/movie.mkv")).toBe(true);
    expect(isDirectVideoUrl("https://cdn.example.com/clip.mov")).toBe(true);
    expect(isDirectVideoUrl("blob:https://example.com/1234-5678")).toBe(true);
    expect(isDirectVideoUrl("data:video/mp4;base64,AAAA")).toBe(true);
    expect(isDirectVideoUrl("https://cdn.example.com/master.m3u8")).toBe(false);
    expect(isDirectVideoUrl("https://cdn.example.com/manifest.bin")).toBe(false);
    expect(isDirectVideoUrl("https://cdn.example.com/stream?id=42")).toBe(false);
    expect(isDirectVideoUrl("https://cdn.example.com/stream?id=42", "video")).toBe(true);
    expect(isDirectVideoUrl("https://cdn.example.com/ep01.mp4", "hls")).toBe(false);
  });

  test("inferMediaMimeType maps extensions and respects explicit MIME types", () => {
    expect(inferMediaMimeType("https://cdn.example.com/ep01.mp4")).toBe("video/mp4");
    expect(inferMediaMimeType("https://cdn.example.com/ep01.webm?sig=1")).toBe("video/webm");
    expect(inferMediaMimeType("https://cdn.example.com/ep01.mov")).toBe("video/quicktime");
    expect(inferMediaMimeType("https://cdn.example.com/ep01.mkv")).toBe("video/x-matroska");
    expect(inferMediaMimeType("https://cdn.example.com/ep01.ogv")).toBe("video/ogg");
    expect(inferMediaMimeType("https://cdn.example.com/master.m3u8")).toBe("application/x-mpegurl");
    expect(inferMediaMimeType("https://cdn.example.com/stream", "video/webm")).toBe("video/webm");
  });

  test("parseTimeRangeAttr parses seconds and MM:SS / HH:MM:SS ranges", () => {
    expect(parseTimeRangeAttr("0,8")).toEqual({ start: 0, end: 8 });
    expect(parseTimeRangeAttr("45-135")).toEqual({ start: 45, end: 135 });
    expect(parseTimeRangeAttr("00:05,01:25")).toEqual({ start: 5, end: 85 });
    expect(parseTimeRangeAttr("00:01:10,00:02:40")).toEqual({ start: 70, end: 160 });
    expect(parseTimeRangeAttr("100,50")).toBeUndefined();
    expect(parseTimeRangeAttr("invalid")).toBeUndefined();
    expect(parseTimeRangeAttr("")).toBeUndefined();
  });

  test("parseChaptersVtt parses chapter cues cleanly", () => {
    const vtt = `WEBVTT

00:00:00.000 --> 00:00:10.000
Prologue

00:00:10.000 --> 00:00:32.500
Action Sequence
Part 2
`;
    expect(parseChaptersVtt(vtt)).toEqual([
      { id: 0, title: "Prologue", start: 0, end: 10 },
      { id: 1, title: "Action Sequence Part 2", start: 10, end: 32.5 },
    ]);
  });
});
