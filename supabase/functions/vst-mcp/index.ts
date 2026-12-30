// Máy chủ MCP của web ThảoChi Stock (Supabase Edge Function, Deno). Mã nguồn nằm trong kho, ghim theo mã commit REV ở hai dòng import dưới đây:
//   all.js = số liệu và công cụ (kèm các file js/ của web), server.ts = HTTP, giao thức MCP, kiểm mã bí mật, đường đọc cơ sở dữ liệu.
// Sửa bất kỳ tệp nào trong đó: đẩy lên GitHub, đổi REV ở cả hai dòng, triển khai lại với --no-verify-jwt (server.ts tự kiểm mã). Kiểm thử: node tests/mcp-fn.test.js
import './shim.ts';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/4a7d8bc7871658dd84121a0ec2b792fe29203740/supabase/functions/vst-mcp/all.js';
import 'https://raw.githubusercontent.com/vietpro1800/vietstock-terminal/4a7d8bc7871658dd84121a0ec2b792fe29203740/supabase/functions/vst-mcp/server.ts';
