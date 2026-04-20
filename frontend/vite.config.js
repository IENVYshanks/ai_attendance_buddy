import { defineConfig } from "vite";
import { resolve } from "node:path";

export default defineConfig({
  server: {
    port: 5173,
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        teachers: resolve(__dirname, "pages/teachers.html"),
        students: resolve(__dirname, "pages/students.html"),
        attendance: resolve(__dirname, "pages/attendance.html"),
      },
    },
  },
});
