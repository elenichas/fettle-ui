/** The arden-house-mobile canvas, built from config.json and setup.json (written by onboarding). */
import config from "./config.json"
import setup from "./setup.json"
import { reactManifest } from "@/project/model/react-manifest"

// both are read as plain JSON (setup's "ai" reads as any string; themes whose appearances set different attributes
// read as a union TypeScript will not match): they are the shapes onboarding wrote
export const manifest = reactManifest(config as Parameters<typeof reactManifest>[0], setup as Parameters<typeof reactManifest>[1])
