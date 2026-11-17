/** The arden-house-mobile canvas, built from config.json and setup.json (written by onboarding). */
import config from "./config.json"
import setup from "./setup.json"
import { reactManifest } from "@/project/model/react-manifest"

// setup.json is read as plain JSON (its "ai" reads as any string): it is the shape onboarding wrote
export const manifest = reactManifest(config, setup as Parameters<typeof reactManifest>[1])
