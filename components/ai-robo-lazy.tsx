"use client";

import dynamic from "next/dynamic";

/** Robo (chat, knowledge base and the SVG mascot) loads as its own chunk after the page is interactive, so it never delays first paint. */
export const AiRoboAssistantLazy = dynamic(() => import("./ai-robo-assistant").then((m) => m.AiRoboAssistant), { ssr: false });
