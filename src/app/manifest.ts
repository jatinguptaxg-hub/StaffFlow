import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "stafflow · People & Payroll",
    short_name: "stafflow",
    description: "Projects, timesheets, people and payroll in one workspace",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f6f8f7",
    theme_color: "#167466",
    icons: [
      { src: "/icon", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
    shortcuts: [
      { name: "Log time", url: "/timesheets" },
      { name: "My payslips", url: "/payslips" },
    ],
  };
}
