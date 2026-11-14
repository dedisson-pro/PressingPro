import type { MetadataRoute } from "next";

// Rend l'application installable sur l'écran d'accueil du téléphone.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "PRESSING PRO",
    short_name: "Pressing Pro",
    description: "Le cockpit du propriétaire de pressing.",
    start_url: "/",
    display: "standalone",
    background_color: "#f5f7fb",
    theme_color: "#1557e0",
    lang: "fr",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
