import "@fontsource/schibsted-grotesk/400.css";
import "@fontsource/schibsted-grotesk/500.css";
import "@fontsource/schibsted-grotesk/600.css";
import "@fontsource/schibsted-grotesk/700.css";
import "@fontsource/schibsted-grotesk/800.css";
import "material-symbols/rounded.css";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import { applyMotionPreference } from "./shared/hooks/useMotionPreference";
import "./shared/styles/reset.scss";
import "./shared/styles/globals.scss";
applyMotionPreference();
// Consilium is also used through Vite's development server on mobile. StrictMode
// deliberately mounts and runs effects twice in that environment, which starts
// duplicate initial synchronisations and can disrupt a draft while the app opens.
createRoot(document.getElementById("root")!).render(<App />);
