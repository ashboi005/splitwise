import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Splitwise",
    short_name: "Splitwise",
    description: "Split trip and home expenses, and see who owes whom.",
    lang: "en-IN",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f3f3f9",
    theme_color: "#f3f3f9",
    categories: ["finance", "travel"],
    icons: [
      { src: "/favicon/web-app-manifest-192x192.png", sizes: "192x192", type: "image/png" },
      { src: "/favicon/web-app-manifest-512x512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/favicon/maskable-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [{ name: "Add expense", url: "/add" }],
  };
}
