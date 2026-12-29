// Máy chủ MCP của web ThảoChi Stock (Supabase Edge Function, Deno). Mã nguồn nằm trong kho, ghim theo mã commit REV ở hai dòng import dưới đây:
//   all.js = số liệu và công cụ (kèm các file js/ của web), server.ts = HTTP, giao thức MCP, kiểm mã bí mật, đường đọc cơ sở dữ liệu.
// Sửa bất kỳ tệp nào trong đó: đẩy lên GitHub, đổi REV ở cả hai dòng, triển khai lại với --no-verify-jwt (server.ts tự kiểm mã). Kiểm thử: node tests/mcp-fn.test.js
import './shim.ts';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/179de3b08978c3be4e45689f2e08b3dbfbaf7574/supabase/functions/vst-mcp/all.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/179de3b08978c3be4e45689f2e08b3dbfbaf7574/supabase/functions/vst-mcp/server.ts';
