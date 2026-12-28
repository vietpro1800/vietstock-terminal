// Các file js/ của web viết cho trình duyệt (gắn vào window.VST). Deno không có window → phải nạp file này trước chúng.
(globalThis as any).window = globalThis;
export {};
