import "@fontsource/dm-sans/400.css";
import "@fontsource/dm-sans/500.css";
import "@fontsource/dm-sans/600.css";
import "@fontsource/dm-sans/700.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";
import "material-symbols/rounded.css";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import "./shared/styles/reset.scss";
import "./shared/styles/globals.scss";
// Consilium is also used through Vite's development server on mobile. StrictMode
// deliberately mounts and runs effects twice in that environment, which starts
// duplicate initial synchronisations and can disrupt a draft while the app opens.
createRoot(document.getElementById("root")!).render(<App />);
