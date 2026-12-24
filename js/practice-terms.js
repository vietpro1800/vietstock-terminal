// Luyện đọc đồ thị – từ điển thuật ngữ (VST.practiceTerms): dữ liệu + hàm thuần. Mẫu hình lấy thẳng từ VST.patterns.LIST nên luôn khớp luật bộ quét.
//   all() → [{ id, g (nhóm), name, aka, text, more, link: [trang, chữ], quiz: { kind, sub | ids }, sk (hình minh họa) }]
//   search(q, nhóm) tìm không dấu theo tên, tên khác rồi tới nội dung; sketch(sk) → SVG minh họa (vẽ tay, không phải số liệu thật)
(function (root) {
  'use strict';
  const VST = root.VST = root.VST || {};
  const GROUPS = [
    { id: 'chart', label: 'Đồ thị và nến' }, { id: 'ind', label: 'Chỉ báo' }, { id: 'pat', label: 'Mẫu hình' }, { id: 'trade', label: 'Giao dịch trên sàn' }, { id: 'risk', label: 'Quản lý vốn' },
    { id: 'flow', label: 'Dòng tiền, thị trường' }, { id: 'quant', label: 'Kiểm chứng chiến lược' }, { id: 'fund', label: 'Cơ bản, định giá' }, { id: 'deriv', label: 'Chứng quyền, phái sinh' },
  ];
  const D = 'dashboard.html', DT = 'Mở Đồ thị kỹ thuật', OV = ['overview.html', 'Xem ở Tổng quan'], QS = ['quant.html?tab=strategy', 'Thử ở Quant'], PR = ['powerrank.html', 'Xem ở Xếp hạng cơ bản'], LR = ['lab.html?tab=risk', 'Tính ở Vị thế & rủi ro'], LV = ['lab.html?tab=value', 'Tính ở Định giá'], CW = ['warrants.html?tab=cw', 'Xem bảng chứng quyền'], FU = ['warrants.html?tab=futures', 'Xem tab phái sinh'];
  // [id, nhóm, tên, tên khác để tìm, giải thích, ví dụ / cách dùng, link, bài luyện]
  const T = [
    // ----- Đồ thị và nến -----
    ['candle', 'chart', 'Nến Nhật', 'candlestick thân nến bóng nến', 'Mỗi nến tóm tắt một phiên bằng bốn giá: mở cửa, cao nhất, thấp nhất, đóng cửa. Thân nến nối giá mở và đóng, bóng nến là phần giá đã chạm tới rồi quay lại.', 'Nến xanh: đóng cửa cao hơn mở cửa. Nến đỏ: ngược lại.', [D, DT], { kind: 'pattern', group: 'candle' }],
    ['heikin', 'chart', 'Nến Heikin Ashi', 'heikin ashi nến trung bình', 'Kiểu nến tính lại từ giá trung bình của phiên này và phiên trước, nên chuỗi nến cùng màu dài hơn và ít nhiễu hơn nến thường. Giá trên nến không phải giá khớp thật.', 'Dễ nhìn xu hướng, nhưng đặt lệnh và cắt lỗ phải theo giá thật. Đổi ở ô Kiểu biểu đồ của Đồ thị kỹ thuật.', [D, DT]],
    ['timeframe', 'chart', 'Khung thời gian', 'timeframe khung ngày tuần', 'Khoảng thời gian mà một nến đại diện: 1 phút, 1 giờ, ngày, tuần. Khung lớn ít nhiễu hơn nhưng báo chậm hơn.', 'Hay dùng: xem xu hướng ở khung tuần, chọn điểm vào ở khung ngày.', [D, DT]],
    ['trend', 'chart', 'Xu hướng', 'trend uptrend downtrend sideway', 'Tăng khi đỉnh sau cao hơn đỉnh trước và đáy sau cao hơn đáy trước. Giảm thì ngược lại. Không rõ thì gọi là đi ngang.', '', [D, DT], { kind: 'read', sub: 'trend' }],
    ['support', 'chart', 'Hỗ trợ', 'support đáy cũ vùng cầu', 'Vùng giá mà trước đây giảm tới thì có người mua và giá quay lên. Là một vùng, không phải một con số chính xác.', 'Khi thủng, hỗ trợ cũ thường thành kháng cự.', [D, DT], { kind: 'read', sub: 'level' }],
    ['resist', 'chart', 'Kháng cự', 'resistance đỉnh cũ vùng cản vùng cung', 'Vùng giá mà trước đây tăng tới thì bị bán và giá quay xuống.', 'Vượt được với khối lượng lớn thì đáng tin hơn vượt lặng lẽ.', [D, DT], { kind: 'read', sub: 'level' }],
    ['breakout', 'chart', 'Phá vỡ', 'breakout break vượt đỉnh', 'Giá đóng cửa vượt ra khỏi vùng đã giữ nó một thời gian: đỉnh cũ, cạnh tam giác, miệng cốc.', 'Phá vỡ trong phiên nhưng đóng cửa quay lại thì chưa tính.', ['patterns.html', 'Tìm mã đang phá vỡ'], { kind: 'pattern', group: 'flow' }],
    ['nr7', 'chart', 'Phiên biên độ hẹp (NR7)', 'nr7 narrow range biên độ hẹp nhất 7 phiên', 'Phiên có khoảng cao thấp hẹp nhất trong 7 phiên gần nhất. Biến động co lại thường đi trước một nhịp chạy mạnh, nhưng không cho biết hướng.', 'Hay dùng: chờ giá vượt đỉnh hoặc thủng đáy của phiên NR7 rồi mới vào.', QS],
    ['pivot', 'chart', 'Điểm xoay (pivot point)', 'pivot point điểm xoay r1 s1', 'Mức tính từ giá cao, thấp, đóng cửa phiên trước: P = (cao + thấp + đóng) / 3, rồi các mức kháng cự R1, R2 và hỗ trợ S1, S2 hai bên.', 'Được nhiều người theo dõi nên hay có phản ứng giá quanh các mức này, nhất là trong phiên.', QS],
    ['orb', 'chart', 'Bứt phá vùng giá đầu phiên (ORB)', 'orb opening range breakout', 'Lấy khoảng cao thấp của 15 hoặc 30 phút đầu phiên; giá vượt lên trên thì mua, thủng xuống dưới thì bán.', 'Hợp với hàng thanh khoản cao như hợp đồng tương lai VN30.', QS],
    ['fakeout', 'chart', 'Phá vỡ giả', 'false breakout bull trap bẫy tăng giá', 'Giá vượt mức quan trọng rồi quay lại ngay. Người mua đuổi bị kẹt, nên giá có thể giảm nhanh sau đó.', 'Đặt cắt lỗ ngay dưới mức phá vỡ để không bị kẹt lâu.', ['patterns.html', 'Xem ở Quét mẫu hình']],
    ['pullback', 'chart', 'Nhịp hồi, nhịp chỉnh', 'pullback retracement điều chỉnh', 'Đoạn giá đi ngược xu hướng chính một thời gian ngắn. Trong xu hướng tăng, nhịp chỉnh nông cho thấy bên bán yếu.', '', [D, DT], { kind: 'read', sub: 'retrace' }],
    ['fib', 'chart', 'Fibonacci thoái lui', 'fibonacci 38,2 50 61,8', 'Chia nhịp tăng hoặc giảm trước đó thành các mức 38,2%, 50%, 61,8% để ước lượng nhịp ngược lại có thể dừng ở đâu.', 'Đo thật trên cổ phiếu Việt Nam, các mức này chưa cho thấy giá quay đầu nhiều hơn mức chọn ngẫu nhiên. Nên dùng để đặt kế hoạch, không phải để dự báo.', [D, DT], { kind: 'read', sub: 'retrace' }],
    ['zigzag', 'chart', 'ZigZag', 'zigzag đỉnh đáy', 'Nối các đỉnh và đáy đáng kể, bỏ qua những nhịp nhỏ hơn một mức % đặt trước. Giúp nhìn rõ cấu trúc đỉnh, đáy.', 'Đoạn cuối của ZigZag có thể vẽ lại khi giá chạy tiếp, nên không dùng làm tín hiệu vào lệnh.', [D, DT]],
    ['gap', 'chart', 'Khoảng trống giá', 'gap', 'Giá mở cửa nhảy hẳn khỏi vùng giá phiên trước, để lại khoảng không có giao dịch.', 'Hay gặp sau tin lớn hoặc ngày không hưởng cổ tức.', ['lab.html?tab=session', 'Thống kê ở Trong phiên']],
    ['base', 'chart', 'Nền giá, tích lũy', 'base accumulation consolidation đi ngang', 'Giai đoạn giá đi ngang trong biên hẹp sau một nhịp tăng. Nền càng chặt, khối lượng càng cạn thì lượng hàng chờ bán càng ít.', '', ['patterns.html', 'Tìm mã đang tạo nền']],
    ['adjprice', 'chart', 'Giá điều chỉnh', 'adjusted price chia tách cổ tức', 'Giá quá khứ đã trừ phần cổ tức, chia tách để đồ thị không bị gãy vào ngày giao dịch không hưởng quyền.', 'Vì vậy giá cũ trên đồ thị có thể khác giá từng thấy trên bảng điện.', [D, DT]],
    ['logscale', 'chart', 'Thang logarit', 'log scale phần trăm', 'Trục giá mà mỗi khoảng cách bằng nhau là cùng một mức phần trăm. Phù hợp khi xem nhiều năm, vì 10 lên 20 và 50 lên 100 đều là tăng gấp đôi.', '', [D, DT]],
    // ----- Chỉ báo -----
    ['ma', 'ind', 'Đường trung bình (MA)', 'moving average sma ema ma20 ma50 ma200', 'Giá đóng cửa trung bình của N phiên gần nhất, vẽ thành đường. MA20 cho xu hướng ngắn, MA50 trung hạn, MA200 dài hạn.', 'SMA tính đều các phiên. EMA nặng về phiên mới nên bám giá sát hơn.', [D, DT], { kind: 'read', sub: 'trend' }],
    ['macross', 'ind', 'Giao cắt vàng, giao cắt tử thần', 'golden cross death cross ma cắt nhau', 'MA50 cắt lên MA200 gọi là giao cắt vàng, cắt xuống là giao cắt tử thần. Báo rất chậm nên hợp để xác nhận xu hướng dài.', '', QS],
    ['rsi', 'ind', 'RSI', 'relative strength index quá mua quá bán', 'Đo sức tăng so với sức giảm trong 14 phiên, thang 0 đến 100. Trên 70 gọi là quá mua, dưới 30 gọi là quá bán.', 'Quá mua không có nghĩa là phải bán: trong xu hướng mạnh RSI có thể trên 70 nhiều tuần.', [D, DT], { kind: 'read', sub: 'rsi' }],
    ['connors', 'ind', 'RSI(2) kiểu Connors', 'connors rsi 2 rsi2', 'Dùng RSI chỉ 2 phiên để bắt nhịp giảm ngắn trong xu hướng tăng: mua khi RSI(2) rất thấp (dưới 10) mà giá vẫn trên MA200, bán khi giá vượt MA5.', 'Giữ lệnh vài phiên, tỷ lệ thắng thường cao nhưng mỗi lệnh lãi ít, nên phí giao dịch ảnh hưởng nhiều.', QS],
    ['macd', 'ind', 'MACD', 'histogram đường tín hiệu', 'Hiệu của hai đường EMA 12 và 26 phiên, kèm đường tín hiệu 9 phiên. Trên 0 là xu hướng ngắn hạn đang mạnh hơn trung hạn.', 'Cột histogram ngắn dần là đà đang yếu đi.', QS],
    ['bb', 'ind', 'Dải Bollinger', 'bollinger bands bó hẹp squeeze', 'MA20 cộng trừ hai lần độ lệch chuẩn. Dải bó hẹp là giá đang ít biến động, thường có nhịp mạnh sau đó nhưng không cho biết chiều nào.', '', [D, DT]],
    ['bbp', 'ind', 'Bollinger %B', 'bollinger %b bbp phần trăm b', 'Vị trí giá đóng cửa trong dải Bollinger: 1 là chạm dải trên, 0 là chạm dải dưới, 0,5 là ở giữa. Trên 1 hoặc dưới 0 là giá nằm ngoài dải.', '', [D, DT]],
    ['envelope', 'ind', 'Dải bao (Envelope)', 'envelope dải bao ma cộng trừ phần trăm', 'Hai đường cách đường trung bình một tỷ lệ cố định, ví dụ trên dưới 5%. Khác Bollinger ở chỗ độ rộng không đổi theo biến động.', '', [D, DT]],
    ['atr', 'ind', 'ATR', 'average true range biên độ dao động', 'Mức dao động trung bình mỗi phiên, tính cả khoảng trống giá. Dùng để đặt cắt lỗ theo độ biến động của từng mã.', 'Ví dụ ATR 3% thì cắt lỗ 2% rất dễ bị chạm chỉ vì dao động thường ngày.', LR, { kind: 'read', sub: 'atr' }],
    ['chandelier', 'ind', 'Dừng lỗ Chandelier', 'chandelier exit dừng lỗ động atr trailing', 'Mức dừng lỗ bằng giá cao nhất N phiên gần nhất trừ một bội số ATR (hay dùng 22 phiên và 3 lần ATR). Khi đang giữ lệnh thì chỉ nhích lên theo giá.', 'Cổ phiếu càng biến động thì khoảng dừng càng rộng, tránh bị văng ra vì dao động bình thường.', QS],
    ['hv', 'ind', 'Biến động lịch sử (HV)', 'historical volatility hv độ biến động', 'Độ lệch chuẩn của mức tăng giảm hằng ngày trong N phiên, quy ra %/năm. Cho biết giá đã dao động mạnh tới đâu.', 'So HV với biến động ngụ ý (IV) của chứng quyền để xem CW đang đắt hay rẻ.', [D, DT]],
    ['adx', 'ind', 'ADX', 'dmi độ mạnh xu hướng', 'Đo xu hướng mạnh hay yếu, không cho biết tăng hay giảm. Trên 25 thường được coi là có xu hướng rõ.', '', QS],
    ['stoch', 'ind', 'Stochastic', 'dao động ngẫu nhiên %k %d', 'So giá đóng cửa với khoảng cao thấp của 14 phiên. Trên 80 là đóng cửa sát đỉnh khoảng đó, dưới 20 là sát đáy.', '', QS],
    ['willr', 'ind', 'Williams %R', 'williams %r williams r', 'Giống Stochastic nhưng thang từ 0 đến −100: trên −20 là đóng cửa sát đỉnh của N phiên, dưới −80 là sát đáy.', '', QS],
    ['stochrsi', 'ind', 'Stochastic RSI', 'stochastic rsi stochrsi', 'Áp công thức Stochastic lên chính đường RSI thay vì lên giá, nên nhạy hơn RSI, chạy từ 0 đến 1 (hoặc 0 đến 100).', 'Rất hay chạm vùng quá mua, quá bán; nên dùng cùng xu hướng chính.', [D, DT]],
    ['roc', 'ind', 'ROC (tốc độ thay đổi)', 'rate of change roc động lượng', 'Phần trăm giá thay đổi so với N phiên trước. Trên 0 là giá cao hơn N phiên trước.', '', QS],
    ['trix', 'ind', 'TRIX', 'trix triple ema', 'Tốc độ thay đổi của đường EMA đã làm mượt ba lần, lọc bớt nhiễu ngắn hạn.', 'Cắt lên 0 hoặc cắt đường tín hiệu thường được đọc là động lượng tăng.', [D, DT]],
    ['aroon', 'ind', 'Aroon', 'aroon up down', 'Đo số phiên kể từ đỉnh cao nhất và đáy thấp nhất trong N phiên, quy ra 0 đến 100. Aroon Up cao, Aroon Down thấp là xu hướng tăng mạnh.', '', [D, DT]],
    ['divergence', 'ind', 'Phân kỳ', 'divergence rsi macd', 'Giá lập đỉnh mới nhưng RSI hoặc MACD không lập đỉnh mới (phân kỳ giảm), hoặc ngược lại ở đáy (phân kỳ tăng). Cho thấy đà yếu dần.', 'Phân kỳ có thể kéo dài lâu, nên chờ giá xác nhận.', ['patterns.html', 'Tìm mã có phân kỳ']],
    ['obv', 'ind', 'OBV', 'on balance volume khối lượng cân bằng', 'Cộng dồn khối lượng phiên tăng, trừ khối lượng phiên giảm. OBV đi lên trước giá có thể là đang có người gom.', '', [D, DT]],
    ['adl', 'ind', 'Tích lũy / Phân phối (A/D)', 'accumulation distribution a/d adl', 'Cộng dồn khối lượng có trọng số theo vị trí giá đóng cửa trong biên độ phiên: đóng sát giá cao thì cộng, sát giá thấp thì trừ.', 'Giá đi ngang mà A/D đi lên có thể là đang được gom.', [D, DT]],
    ['cmf', 'ind', 'Dòng tiền Chaikin (CMF)', 'chaikin money flow cmf', 'Tổng khối lượng có trọng số kiểu A/D trong N phiên chia tổng khối lượng, dao động quanh 0. Trên 0 là áp lực mua chiếm ưu thế.', '', [D, DT]],
    ['mfi', 'ind', 'MFI', 'money flow index dòng tiền', 'Giống RSI nhưng có tính khối lượng, thang 0 đến 100.', '', QS],
    ['vprofile', 'ind', 'Hồ sơ khối lượng (Volume Profile)', 'volume profile vp poc vùng giá trị value area hồ sơ khối lượng theo phiên svp', 'Biểu đồ ngang cho biết ở mỗi vùng giá đã khớp bao nhiêu khối lượng trong một khoảng thời gian. Vùng khớp nhiều nhất gọi là POC; vùng chứa khoảng 70% khối lượng gọi là vùng giá trị.', 'Vùng khớp nhiều thường đóng vai hỗ trợ hoặc kháng cự; vùng khớp ít thì giá hay đi nhanh qua. Có ở Đồ thị kỹ thuật, chỉ báo VP.', [D, DT]],
    ['vwap', 'ind', 'VWAP', 'giá trung bình theo khối lượng', 'Giá trung bình có tính trọng số theo khối lượng. Giá trên VWAP nghĩa là phần lớn người mua trong kỳ đang có lãi.', '', [D, DT]],
    ['ichimoku', 'ind', 'Ichimoku', 'mây kumo tenkan kijun', 'Bộ năm đường của Nhật gồm cả vùng mây. Giá trên mây là xu hướng tăng, dưới mây là giảm, trong mây là chưa rõ.', '', [D, DT]],
    ['keltner', 'ind', 'Kênh Keltner', 'keltner channel kc', 'Đường trung bình EMA cộng trừ một bội số ATR. Giống dải Bollinger nhưng đo độ rộng bằng ATR nên mượt hơn.', 'Bollinger co vào bên trong kênh Keltner là dấu hiệu nén biến động, hay đi trước một nhịp chạy mạnh.', [D, DT]],
    ['donchian', 'ind', 'Kênh Donchian', 'donchian channel dc turtle', 'Đường trên là giá cao nhất, đường dưới là giá thấp nhất của N phiên gần nhất.', 'Quy tắc Rùa: mua khi giá vượt đỉnh 20 phiên, thoát khi thủng đáy 10 phiên.', [D, DT]],
    ['psar', 'ind', 'Parabolic SAR', 'parabolic sar psar stop and reverse', 'Chuỗi chấm dưới giá khi xu hướng tăng, trên giá khi xu hướng giảm, nhích dần theo giá. Giá chạm chấm thì đảo chiều.', 'Hay dùng làm điểm dừng lỗ di động; trong thị trường đi ngang báo đảo chiều liên tục.', [D, DT]],
    ['supertrend', 'ind', 'Supertrend', 'siêu xu hướng', 'Đường bám giá dựa trên ATR, đổi màu khi giá đóng cửa cắt qua. Dùng như mức cắt lỗ động.', '', QS],
    ['rs', 'ind', 'Sức mạnh giá RS', 'relative strength rating ibd so với thị trường', 'Xếp hạng 1 đến 99 xem một mã tăng mạnh hơn bao nhiêu phần trăm số mã còn lại trong năm qua. Khác với RSI.', 'RS 90 nghĩa là mạnh hơn khoảng 90% thị trường.', OV],
    ['rrg', 'ind', 'RRG', 'relative rotation graph luân chuyển ngành', 'Đồ thị bốn góc cho thấy ngành nào đang mạnh lên hay yếu đi so với VN-Index: Dẫn đầu, Suy yếu, Tụt hậu, Cải thiện.', '', ['rrg.html', 'Mở RRG']],
    // ----- Giao dịch trên sàn -----
    ['band', 'trade', 'Giá trần, giá sàn', 'biên độ dao động ceiling floor tím xanh lam', 'Giá cao nhất và thấp nhất được đặt trong phiên. Biên độ thông thường: HOSE 7%, UPCoM 15% so với giá tham chiếu (cổ phiếu trên HNX 10% đến hết 23/12/2026, sau đó chuyển sang HOSE).', 'Trần trắng bên bán thì không mua được, sàn trắng bên mua thì không bán được.', ['priceboard.html', 'Mở Bảng giá']],
    ['ref', 'trade', 'Giá tham chiếu', 'reference price tc vàng', 'Mốc để tính tăng giảm và giá trần sàn. HOSE lấy giá đóng cửa phiên trước, UPCoM lấy giá bình quân phiên trước.', '', ['priceboard.html', 'Mở Bảng giá']],
    ['t2', 'trade', 'T+2', 'ngày thanh toán hàng về', 'Mua hôm nay thì cổ phiếu về vào chiều ngày làm việc thứ hai sau đó và bán được từ lúc ấy. Trước đó giá giảm cũng phải giữ.', 'Mua sáng thứ Năm, sớm nhất chiều thứ Hai mới bán được.', LR, { kind: 'money', sub: 'settle' }],
    ['ato', 'trade', 'ATO, ATC', 'khớp lệnh định kỳ mở cửa đóng cửa', 'Lệnh mua bán ở giá khớp mở cửa (ATO) hoặc đóng cửa (ATC). Không biết trước giá, chỉ biết sẽ được ưu tiên khớp hơn lệnh có giá.', 'ATC trên HOSE là 14h30 đến 14h45.', ['priceboard.html', 'Mở Bảng giá']],
    ['lot', 'trade', 'Lô chẵn, lô lẻ', 'lot 100 cổ phiếu', 'Một lô chẵn là 100 cổ phiếu. Dưới 100 là lô lẻ, giao dịch ở bảng riêng và khó khớp hơn.', '', LR, { kind: 'money', sub: 'size' }],
    ['order', 'trade', 'Lệnh LO, lệnh MP', 'loại lệnh lệnh giới hạn lệnh thị trường limit market order', 'LO (lệnh giới hạn): mua hoặc bán ở đúng giá đặt hoặc giá tốt hơn, chưa khớp thì chờ trong sổ lệnh. MP (lệnh thị trường): mua hoặc bán ngay ở giá tốt nhất đang có, chỉ đặt được trong phiên khớp lệnh liên tục.', 'LO kiểm soát được giá nhưng có thể không khớp. MP khớp nhanh nhưng giá có thể kém hơn dự tính khi sổ lệnh mỏng.', [D, DT]],
    ['etf', 'trade', 'Quỹ ETF', 'etf quỹ hoán đổi danh mục quỹ chỉ số', 'Quỹ đầu tư mô phỏng một chỉ số (ví dụ VN30), chứng chỉ quỹ mua bán trên sàn như một cổ phiếu.', 'Mua một chứng chỉ quỹ là sở hữu gián tiếp cả rổ cổ phiếu của chỉ số, phí thấp, không phải tự chọn mã.', [D, DT]],
    ['fee', 'trade', 'Phí và thuế bán', 'phí giao dịch thuế 0,1%', 'Phí trả cho công ty chứng khoán cả khi mua lẫn bán. Thuế bán 0,1% giá trị bán, lỗ vẫn phải đóng.', 'Với phí 0,15% mỗi chiều, giá phải tăng khoảng 0,4% mới hòa vốn.', QS, { kind: 'money', sub: 'cost' }],
    ['liquidity', 'trade', 'Thanh khoản', 'liquidity khối lượng giá trị giao dịch gtgd', 'Mức dễ mua bán mà không làm giá chạy. Đo bằng giá trị giao dịch trung bình mỗi phiên.', 'Mã giao dịch 1 tỷ mỗi phiên thì bán 500 triệu sẽ rất khó.', ['quant.html?tab=scan', 'Lọc mã theo thanh khoản']],
    ['slippage', 'trade', 'Trượt giá', 'slippage', 'Chênh lệch giữa giá định mua bán và giá khớp thật. Lớn khi mã ít thanh khoản hoặc giá chạy nhanh.', '', QS],
    ['orderbook', 'trade', 'Sổ lệnh', 'order book bước giá dư mua dư bán', 'Danh sách lệnh đang chờ mua và chờ bán ở từng bước giá. Lệnh có thể bị hủy nên không phải là cam kết.', '', ['priceboard.html', 'Mở Bảng giá']],
    ['active', 'trade', 'Mua chủ động, bán chủ động', 'active buy sell khớp lệnh', 'Mua chủ động là người mua chấp nhận giá đang chào bán để khớp ngay. Bán chủ động là người bán chấp nhận giá đang chào mua.', '', OV],
    ['putthrough', 'trade', 'Giao dịch thỏa thuận', 'put through', 'Hai bên tự thống nhất giá và khối lượng rồi báo lên sàn, không khớp qua sổ lệnh. Thường là lô lớn.', '', ['priceboard.html', 'Xem tab Thỏa thuận']],
    ['margin', 'trade', 'Ký quỹ (margin)', 'vay margin call giải chấp', 'Vay công ty chứng khoán để mua thêm. Lãi và lỗ đều phóng to, lại mất lãi vay. Tài sản giảm dưới ngưỡng thì bị gọi nộp thêm tiền hoặc bị bán.', 'Vay bằng đúng vốn tự có thì giá giảm 20% là mất 40% vốn.', LR],
    ['exright', 'trade', 'Ngày giao dịch không hưởng quyền', 'gdkhq cổ tức quyền mua', 'Mua từ ngày này thì không được nhận cổ tức hoặc quyền sắp trả. Giá tham chiếu được trừ đi tương ứng.', '', [D, DT]],
    // ----- Quản lý vốn -----
    ['stop', 'risk', 'Cắt lỗ', 'stop loss dừng lỗ', 'Mức giá mà chạm tới thì bán để giữ vốn, đặt trước khi mua. Nên đặt ở chỗ mà nếu giá tới đó thì lý do mua không còn đúng.', 'Trên sàn Việt Nam, cổ phiếu chưa về hoặc nằm sàn thì không cắt ngay được.', LR, { kind: 'money', sub: 'size' }],
    ['target', 'risk', 'Chốt lời', 'take profit mục tiêu', 'Mức giá dự định bán để lấy lãi. Có thể bán từng phần để vừa giữ lãi vừa theo xu hướng.', '', LR],
    ['trail', 'risk', 'Cắt lỗ động', 'trailing stop', 'Mức cắt lỗ được dời lên theo giá và không bao giờ hạ xuống. Giữ được phần lớn lãi khi xu hướng kéo dài.', '', QS],
    ['bottomfish', 'risk', 'Bắt đáy', 'bat day bắt dao rơi mua khi giảm mạnh', 'Mua khi giá đang giảm mạnh vì đoán đã chạm đáy.', 'Đáy thường chỉ rõ sau khi đã qua. Chờ giá tạo đáy cao hơn hoặc vượt đỉnh gần nhất thì chắc hơn, đổi lại mua giá cao hơn một chút.', ['lab.html?tab=bottom', 'Xem các đáy lớn VN-Index']],
    ['size', 'risk', 'Khối lượng theo rủi ro', 'position sizing 1% vốn', 'Chọn số cổ phiếu sao cho nếu chạm cắt lỗ thì chỉ mất một phần nhỏ của vốn, thường 1 đến 2%.', 'Vốn 100 triệu, chịu lỗ 1 triệu, mỗi cổ phiếu lỗ 1.000 đ thì mua 1.000 cổ phiếu.', LR, { kind: 'money', sub: 'size' }],
    ['rr', 'risk', 'Tỷ lệ lời lỗ (R:R)', 'risk reward', 'Khoảng cách tới mục tiêu chia cho khoảng cách tới cắt lỗ. Tỷ lệ 2 thì chỉ cần thắng khoảng 1/3 số lệnh là hòa vốn, chưa tính phí.', '', LR, { kind: 'money', sub: 'rr' }],
    ['rmulti', 'risk', 'R', 'r multiple bội số r', 'Số tiền chịu lỗ ban đầu của một lệnh gọi là 1R. Lãi 3R là lãi gấp ba số tiền đã dám mất. Dùng R để so các lệnh to nhỏ khác nhau.', '', LR],
    ['drawdown', 'risk', 'Sụt giảm tối đa', 'max drawdown dd', 'Mức giảm lớn nhất từ một đỉnh tài khoản tới đáy sau đó.', 'Sụt 50% thì cần lãi 100% mới về lại chỗ cũ.', ['lab.html?tab=profile', 'Xem ở Hồ sơ rủi ro'], { kind: 'money', sub: 'recover' }],
    ['avgdown', 'risk', 'Bình quân giá xuống', 'average down trung bình giá nhồi lệnh', 'Mua thêm khi giá giảm để hạ giá vốn. Số tiền chịu rủi ro tăng lên đúng lúc thị trường đang nói mình sai, nên dễ thành lỗ lớn.', '', LR, { kind: 'money', sub: 'avg' }],
    ['diversify', 'risk', 'Đa dạng hóa', 'phân tán tương quan', 'Chia tiền vào những mã không lên xuống cùng nhau. Mười mã ngân hàng vẫn gần như một lệnh.', '', ['lab.html?tab=correl', 'Đo ở Tương quan']],
    ['kelly', 'risk', 'Công thức Kelly', 'kelly criterion', 'Công thức tính phần vốn nên đặt theo tỷ lệ thắng và tỷ lệ lời lỗ. Kết quả thường quá mạo hiểm, nhiều người chỉ dùng một nửa hoặc ít hơn.', '', LR],
    ['dca', 'risk', 'Tích sản đều (DCA)', 'dollar cost averaging mua đều', 'Mua một số tiền cố định theo lịch, bất kể giá. Giúp giữ kỷ luật, nhưng không tránh được lỗ nếu tài sản giảm dài hạn.', '', ['lab.html?tab=dca', 'Tính ở Tích sản & lãi kép']],
    // ----- Dòng tiền, thị trường -----
    ['vnindex', 'flow', 'VN-Index', 'chỉ số vn30 hnx upcom', 'Chỉ số của mọi cổ phiếu trên HOSE, tính theo vốn hóa nên mã lớn kéo chỉ số nhiều hơn. VN30 là 30 mã lớn, thanh khoản cao.', 'Chỉ số tăng mà đa số mã giảm là chuyện thường gặp.', OV],
    ['breadth', 'flow', 'Độ rộng thị trường', 'breadth advance decline số mã tăng giảm', 'So số mã tăng với số mã giảm. Chỉ số lập đỉnh mà ít mã tăng theo là dấu hiệu đà tăng hẹp dần.', '', OV],
    ['foreign', 'flow', 'Khối ngoại mua bán ròng', 'nước ngoài net buy', 'Giá trị nhà đầu tư nước ngoài mua trừ đi bán. Có ảnh hưởng tâm lý, nhưng họ có thể bán ròng nhiều tháng mà giá vẫn tăng.', '', OV],
    ['room', 'flow', 'Room ngoại', 'room nước ngoài tỷ lệ sở hữu tối đa foreign ownership limit hết room', 'Tỷ lệ cổ phần tối đa mà nhà đầu tư nước ngoài được nắm giữ ở một công ty, thường 49% hoặc 30% với ngân hàng. Phần còn được mua gọi là room còn lại.', 'Mã đã hết room thì nhà đầu tư nước ngoài chỉ mua được khi có nhà đầu tư nước ngoài khác bán ra.', OV],
    ['prop', 'flow', 'Tự doanh', 'proprietary trading', 'Công ty chứng khoán mua bán bằng tiền của chính họ. Một phần là để phòng hộ chứng quyền, nên không phải lúc nào cũng là nhận định về giá.', '', ['reader.html', 'Đọc tin thị trường']],
    ['rotation', 'flow', 'Luân chuyển dòng tiền', 'sector rotation ngành', 'Tiền rời nhóm này sang nhóm khác trong khi chỉ số chung có thể đứng yên.', '', ['heatmap.html', 'Mở Bản đồ dòng tiền']],
    ['distday', 'flow', 'Ngày phân phối', 'distribution day o’neil', 'Phiên chỉ số giảm từ 0,2% với khối lượng cao hơn phiên trước. Nhiều ngày như vậy trong vài tuần thường gặp trước các nhịp giảm.', '', OV],
    ['ftd', 'flow', 'Ngày bùng nổ theo đà', 'follow through day ftd', 'Sau khi thị trường tạo đáy, một phiên tăng mạnh với khối lượng cao hơn phiên trước, thường từ phiên thứ tư của nhịp hồi. Dấu hiệu để bắt đầu mua lại từng phần.', 'Không phải ngày bùng nổ nào cũng thành xu hướng tăng.', OV],
    ['fomo', 'flow', 'FOMO', 'sợ bỏ lỡ mua đuổi', 'Mua chỉ vì thấy giá tăng và sợ lỡ. Thường vào ở giá xa nền nên cắt lỗ phải rất rộng.', '', ['quant.html?tab=daily', 'Xem mã báo mua hôm nay']],
    ['bullbear', 'flow', 'Thị trường giá lên, giá xuống', 'bull bear market thị trường bò gấu', 'Thị trường giá lên (bull) là giai đoạn chỉ số tăng kéo dài. Thị trường giá xuống (bear) thường được gọi khi chỉ số giảm từ 20% trở lên so với đỉnh gần nhất.', 'Trong thị trường giá xuống, phần lớn cổ phiếu giảm theo dù doanh nghiệp vẫn tốt.', OV],
    ['fng', 'flow', 'Sợ hãi và tham lam', 'fear greed tâm lý', 'Thang 0 đến 100 gộp nhiều số đo tâm lý thị trường. Sợ hãi tột độ thường ở gần các đáy, nhưng có thể kéo dài nhiều tuần.', '', OV],
    // ----- Kiểm chứng chiến lược -----
    ['backtest', 'quant', 'Backtest', 'kiểm thử quá khứ', 'Chạy một bộ quy tắc mua bán trên giá quá khứ để xem kết quả. Chỉ đáng tin khi có phí, thuế, T+2, trượt giá và không dùng thông tin tương lai.', '', QS],
    ['overfit', 'quant', 'Khớp quá mức', 'overfitting curve fitting', 'Chỉnh tham số cho vừa khít quá khứ nên kết quả đẹp nhưng ra tương lai thì hỏng. Thử càng nhiều tham số càng dễ mắc.', '', QS],
    ['oos', 'quant', 'Giai đoạn kiểm chứng', 'out of sample walk forward', 'Phần dữ liệu để riêng, không dùng khi chọn quy tắc, rồi mới chạy thử. Kết quả ở phần này mới đáng tham khảo.', '', ['quant.html?tab=rank', 'Xem ở Xếp hạng chiến lược']],
    ['sharpe', 'quant', 'Sharpe', 'sharpe ratio sortino', 'Lợi nhuận chia cho độ biến động. Trên 1 là khá, trên 2 là hiếm. Cùng lợi nhuận mà ít lên xuống thì Sharpe cao hơn.', '', ['quant.html?tab=rank', 'Xem ở Xếp hạng chiến lược']],
    ['cagr', 'quant', 'CAGR', 'lãi kép năm', 'Mức tăng trung bình mỗi năm nếu tính lãi kép. Tăng gấp đôi sau 5 năm là CAGR khoảng 15%.', '', ['lab.html?tab=dca', 'Tính ở Tích sản & lãi kép']],
    ['winrate', 'quant', 'Tỷ lệ thắng', 'win rate', 'Phần trăm số lệnh có lãi. Tỷ lệ thắng cao vẫn có thể lỗ nếu lệnh thua to hơn lệnh thắng nhiều.', '', QS, { kind: 'money', sub: 'rr' }],
    ['pf', 'quant', 'Profit factor', 'hệ số lợi nhuận', 'Tổng tiền lãi chia tổng tiền lỗ. Trên 1 là có lãi, từ 1,5 trở lên là khá nếu có đủ nhiều lệnh.', '', QS],
    ['expect', 'quant', 'Kỳ vọng mỗi lệnh', 'expectancy kỳ vọng lợi nhuận trung bình mỗi lệnh', 'Trung bình một lệnh mang về bao nhiêu sau khi tính cả lệnh thắng và lệnh thua: tỷ lệ thắng nhân lãi trung bình, trừ tỷ lệ thua nhân lỗ trung bình.', 'Kỳ vọng dương và đủ nhiều lệnh thì bộ quy tắc mới đáng dùng. Tỷ lệ thắng thấp vẫn có thể có kỳ vọng dương nếu lãi to hơn lỗ nhiều.', QS],
    ['survivor', 'quant', 'Thiên lệch sống sót', 'survivorship bias', 'Chỉ kiểm thử trên mã còn niêm yết nên bỏ sót những mã đã phá sản, hủy niêm yết. Kết quả vì thế đẹp hơn thực tế.', '', QS],
    ['beta', 'quant', 'Beta', 'hệ số beta', 'Mã này nhạy với thị trường tới đâu. Beta 1,3 nghĩa là chỉ số tăng 1% thì mã thường tăng khoảng 1,3%, giảm cũng vậy.', '', ['lab.html?tab=correl', 'Đo ở Tương quan']],
    ['hold', 'quant', 'Mua và giữ', 'buy and hold mốc so sánh', 'Mua từ đầu và giữ tới cuối, dùng làm mốc. Chiến lược phức tạp mà không hơn mua và giữ sau phí thì không đáng công.', '', QS],
    // ----- Cơ bản, định giá -----
    ['mcap', 'fund', 'Vốn hóa', 'market cap', 'Giá nhân số cổ phiếu đang lưu hành, tức là giá của cả công ty trên sàn.', '', PR],
    ['eps', 'fund', 'EPS', 'lợi nhuận mỗi cổ phiếu', 'Lợi nhuận sau thuế của cổ đông chia cho số cổ phiếu, thường lấy bốn quý gần nhất.', '', PR],
    ['pe', 'fund', 'P/E', 'price earnings hệ số giá trên lợi nhuận', 'Giá chia EPS: đang trả bao nhiêu đồng cho một đồng lợi nhuận mỗi năm. So với ngành và với chính nó trong quá khứ.', 'P/E thấp có thể vì rẻ, cũng có thể vì lợi nhuận sắp giảm hoặc vừa có khoản lãi bất thường.', LV],
    ['pb', 'fund', 'P/B', 'price to book giá trị sổ sách bvps', 'Giá chia giá trị sổ sách mỗi cổ phiếu. Hay dùng cho ngân hàng, chứng khoán. ROE càng cao thì P/B hợp lý càng cao.', '', LV],
    ['roe', 'fund', 'ROE', 'return on equity', 'Lợi nhuận chia vốn chủ sở hữu: một đồng vốn của cổ đông tạo ra bao nhiêu lãi mỗi năm. ROE cao nhờ vay nhiều thì rủi ro hơn.', '', PR],
    ['evebitda', 'fund', 'EV/EBITDA', 'enterprise value giá trị doanh nghiệp ebitda', 'Giá trị doanh nghiệp (vốn hóa cộng nợ vay trừ tiền mặt) chia lợi nhuận trước lãi vay, thuế và khấu hao. So được các công ty vay nợ nhiều ít khác nhau.', 'Ít dùng cho ngân hàng, chứng khoán, bảo hiểm vì nợ là hoạt động kinh doanh của họ.', PR],
    ['roa', 'fund', 'ROA', 'return on assets', 'Lợi nhuận chia tổng tài sản. Dùng để so doanh nghiệp vay nhiều với doanh nghiệp vay ít.', '', PR],
    ['grossm', 'fund', 'Biên lợi nhuận gộp', 'gross margin', 'Phần còn lại của doanh thu sau giá vốn. Biên cao và ổn định thường là có lợi thế cạnh tranh.', '', PR],
    ['de', 'fund', 'Nợ trên vốn chủ', 'debt equity đòn bẩy', 'Nợ chia vốn chủ sở hữu. Mức nào là cao tùy ngành: ngân hàng, bất động sản luôn cao hơn bán lẻ, công nghệ.', '', PR],
    ['npl', 'fund', 'Nợ xấu (NPL)', 'bao phủ nợ xấu llr ngân hàng', 'Tỷ lệ cho vay quá hạn trên 90 ngày hoặc khó đòi. Đọc cùng tỷ lệ bao phủ: quỹ dự phòng chia cho nợ xấu.', '', PR],
    ['nim', 'fund', 'NIM', 'biên lãi thuần ngân hàng', 'Chênh lệch giữa lãi thu từ cho vay và lãi trả cho người gửi, tính trên tài sản sinh lãi.', '', PR],
    ['casa', 'fund', 'CASA', 'casa tiền gửi không kỳ hạn current account saving account', 'Tỷ lệ tiền gửi không kỳ hạn trên tổng tiền gửi của ngân hàng. Đây là nguồn vốn rẻ nhất.', 'CASA cao giúp ngân hàng giữ NIM tốt khi lãi suất huy động tăng.', PR],
    ['ldr', 'fund', 'LDR', 'ldr loan to deposit cho vay trên huy động', 'Tỷ lệ dư nợ cho vay trên tiền gửi huy động. Ngân hàng Nhà nước đặt trần cho chỉ tiêu này.', 'LDR sát trần thì ngân hàng khó tăng tín dụng nhanh nếu không huy động thêm.', PR],
    ['cir', 'fund', 'CIR', 'cir cost to income chi phí trên thu nhập', 'Chi phí hoạt động chia tổng thu nhập hoạt động của ngân hàng. Càng thấp càng hiệu quả.', '', PR],
    ['car', 'fund', 'CAR', 'car hệ số an toàn vốn basel', 'Vốn tự có chia tài sản có rủi ro. Theo quy định, ngân hàng phải giữ tối thiểu 8%.', 'CAR thấp sát mức tối thiểu thì ngân hàng phải tăng vốn hoặc chậm cho vay lại.', PR],
    ['dcf', 'fund', 'Chiết khấu dòng tiền (DCF)', 'discounted cash flow wacc', 'Ước lượng tiền doanh nghiệp tạo ra trong tương lai rồi quy về giá trị hôm nay. Rất nhạy với giả định tăng trưởng và lãi suất chiết khấu.', 'Nên xem khoảng giá trị, đừng tin một con số.', LV],
    ['divy', 'fund', 'Lợi suất cổ tức', 'dividend yield', 'Cổ tức tiền mặt một năm chia giá cổ phiếu. Lợi suất rất cao đôi khi vì giá vừa giảm mạnh.', '', PR],
    ['mos', 'fund', 'Biên an toàn', 'margin of safety graham', 'Chỉ mua khi giá thấp hơn giá trị ước tính một khoảng đủ lớn, để lỡ tính sai vẫn không lỗ nặng.', '', LV],
    ['fcf', 'fund', 'Dòng tiền tự do (FCF)', 'free cash flow fcf dòng tiền tự do', 'Tiền thu từ kinh doanh trừ tiền chi mua sắm, xây dựng tài sản. Là phần tiền thật còn lại để trả cổ tức, trả nợ hoặc mở rộng.', 'Lãi trên giấy cao mà dòng tiền tự do âm nhiều năm liền là dấu hiệu cần xem kỹ khoản phải thu và hàng tồn kho.', PR],
    ['peg', 'fund', 'PEG', 'peg price earnings growth', 'P/E chia tốc độ tăng EPS dự kiến (tính theo %). PEG quanh 1 thường được coi là giá hợp lý với mức tăng trưởng; dưới 1 là rẻ so với tăng trưởng.', 'Chỉ dùng được khi EPS tăng đều; tăng trưởng dự phóng sai thì PEG sai theo.', LV],
    ['dilution', 'fund', 'Phát hành thêm, pha loãng', 'phát hành thêm cổ phiếu pha loãng dilution chào bán quyền mua', 'Doanh nghiệp tăng số cổ phiếu (chào bán, trả cổ tức bằng cổ phiếu, chuyển đổi trái phiếu, ESOP). Cùng lợi nhuận chia cho nhiều cổ phiếu hơn nên EPS giảm.', 'Chào bán để làm dự án sinh lời thì có thể tốt về sau; phát hành liên tục mà lợi nhuận không tăng theo là bất lợi cho cổ đông cũ.', LV],
    ['esop', 'fund', 'ESOP', 'esop cổ phiếu thưởng nhân viên phát hành cho cán bộ nhân viên', 'Doanh nghiệp bán hoặc thưởng cổ phiếu cho nhân viên, thường giá thấp hơn thị giá, để giữ người và gắn quyền lợi với cổ đông.', 'Đợt lớn hoặc giá quá rẻ làm pha loãng cổ đông hiện hữu. Cổ phiếu ESOP thường bị hạn chế chuyển nhượng một thời gian.', LV],
    ['treasury', 'fund', 'Cổ phiếu quỹ', 'cổ phiếu quỹ mua lại buyback treasury stock', 'Cổ phiếu do chính doanh nghiệp mua lại từ thị trường. Không được chia cổ tức, không có quyền biểu quyết, và không tính vào số cổ phiếu khi tính EPS.', 'Mua lại khi giá thấp hơn giá trị thường là tín hiệu ban lãnh đạo thấy cổ phiếu rẻ, nhưng cũng làm giảm tiền mặt của công ty.', LV],
    ['freefloat', 'flow', 'Cổ phiếu tự do chuyển nhượng (free float)', 'free float tỷ lệ tự do chuyển nhượng cổ phiếu lưu hành tự do', 'Phần cổ phiếu thực sự có thể mua bán trên thị trường, sau khi trừ phần cổ đông lớn, Nhà nước, cổ đông chiến lược và cổ phiếu bị hạn chế chuyển nhượng nắm giữ.', 'Free float thấp thì cung ít, giá dễ bị đẩy mạnh cả hai chiều. Chỉ số như VN30 tính trọng số theo vốn hóa tự do chuyển nhượng.', OV],
    // ----- Chứng quyền, phái sinh -----
    ['cw', 'deriv', 'Chứng quyền có bảo đảm (CW)', 'covered warrant', 'Quyền nhận chênh lệch nếu cổ phiếu cơ sở cao hơn giá thực hiện khi đáo hạn, do công ty chứng khoán phát hành. Lỗ tối đa bằng số tiền mua CW.', 'Hết hạn mà giá cơ sở dưới giá thực hiện thì mất toàn bộ.', CW],
    ['strike', 'deriv', 'Giá thực hiện, tỷ lệ chuyển đổi', 'strike conversion ratio', 'Giá thực hiện là mốc để tính lãi khi đáo hạn. Tỷ lệ chuyển đổi 4:1 nghĩa là 4 CW ứng với 1 cổ phiếu.', '', CW],
    ['breakeven', 'deriv', 'Điểm hòa vốn của CW', 'hòa vốn', 'Giá thực hiện cộng giá CW nhân tỷ lệ chuyển đổi. Cổ phiếu cơ sở phải vượt mức này khi đáo hạn thì người mua CW mới có lãi.', '', ['warrants.html?tab=pick', 'Chọn CW theo nhận định']],
    ['theta', 'deriv', 'Hao mòn thời gian', 'theta', 'Phần giá CW mất đi mỗi ngày khi cổ phiếu cơ sở đứng yên. Càng gần đáo hạn mất càng nhanh.', '', CW],
    ['iv', 'deriv', 'Biến động ngụ ý (IV)', 'implied volatility', 'Mức biến động mà giá CW đang ngầm tính. IV cao hơn hẳn các mã cùng cổ phiếu cơ sở thì CW đó đang đắt.', '', CW],
    ['delta', 'deriv', 'Delta của CW', 'delta độ nhạy', 'Mức giá trị quyền thay đổi khi cổ phiếu cơ sở tăng 1 đồng, từ 0 đến 1 (CW mua). CW sâu trong tiền có delta gần 1, CW xa ngoài tiền gần 0.', 'Delta nhân đòn bẩy đơn giản ra đòn bẩy hiệu dụng: cổ phiếu tăng 1% thì CW tăng khoảng bấy nhiêu %.', CW],
    ['futures', 'deriv', 'Hợp đồng tương lai VN30', 'vn30f1m phái sinh long short', 'Hợp đồng mua hoặc bán VN30 ở một ngày trong tương lai. Đánh được cả hai chiều, mua bán ngay trong ngày, chỉ cần ký quỹ một phần.', 'Mỗi điểm là 100.000 đ một hợp đồng.', FU],
    ['basis', 'deriv', 'Chênh lệch (basis)', 'basis dương âm', 'Giá hợp đồng tương lai trừ VN30. Tới ngày đáo hạn thì chênh lệch về gần 0.', '', FU],
    ['oi', 'deriv', 'Khối lượng mở (OI)', 'open interest oi khối lượng mở', 'Số hợp đồng tương lai đang còn mở, chưa được đóng hay đáo hạn. Khác khối lượng khớp trong phiên.', 'Giá tăng kèm OI tăng: tiền mới vào vị thế mua. Giá tăng mà OI giảm: chủ yếu là bên bán khống đóng vị thế.', FU],
    ['expiry', 'deriv', 'Ngày đáo hạn phái sinh', 'thứ năm tuần thứ ba', 'Thứ Năm tuần thứ ba của tháng đáo hạn. Cuối phiên đó VN30 có thể biến động mạnh hơn thường ngày.', '', FU],
    ['short', 'deriv', 'Bán khống', 'short sell', 'Bán trước, mua lại sau để kiếm lời khi giá giảm. Ở Việt Nam làm được với hợp đồng tương lai, chưa làm được với cổ phiếu thường.', '', FU],
    ['pip', 'deriv', 'Pip, lô (Forex)', 'pip lot lô chuẩn mini micro', 'Pip là bước giá nhỏ quen dùng của một cặp tiền: 0,0001 với phần lớn cặp, 0,01 với cặp có yên Nhật. Một lô chuẩn là 100.000 đơn vị đồng gốc (vàng: 100 ounce).', 'Khối lượng lệnh nên tính từ số tiền chấp nhận mất và khoảng dừng lỗ theo pip, không đặt theo cảm giác.', ['forex.html', 'Tính ở Forex & Vàng']],
    ['spread', 'deriv', 'Spread (chênh lệch mua bán)', 'spread chênh lệch giá mua bán bid ask', 'Khoảng cách giữa giá chào bán và giá chào mua. Mỗi lần vào lệnh coi như mất ngay khoản này.', 'Spread giãn rộng lúc tin lớn và lúc ít thanh khoản (đầu phiên Á, cuối tuần với coin), lệnh ngắn hạn chịu thiệt nhiều nhất.', ['forex.html', 'Xem ở Forex & Vàng']],
    ['swap', 'deriv', 'Phí qua đêm (swap)', 'swap rollover phí qua đêm', 'Tiền trả hoặc nhận khi giữ lệnh Forex qua đêm, theo chênh lệch lãi suất của hai đồng tiền trong cặp.', 'Giữ lệnh nhiều tuần thì swap có thể lớn hơn cả phí giao dịch.', ['forex.html', 'Xem ở Forex & Vàng']],
    ['funding', 'deriv', 'Phí funding (coin)', 'funding rate phí funding hợp đồng vĩnh cửu perpetual', 'Khoản trả qua lại định kỳ giữa bên mua và bên bán hợp đồng vĩnh cửu, giữ giá hợp đồng sát giá giao ngay. Funding dương thì bên mua trả bên bán.', 'Funding dương cao kéo dài cho thấy nhiều người đang dùng đòn bẩy mua, dễ có nhịp giảm quét vị thế.', ['crypto.html', 'Xem ở Coin']],
  ];

  // Hình minh họa: nến [mở, cao, thấp, đóng] (0–100) hoặc đường [x, y]; line = đường phá vỡ.
  const dn = [[88, 92, 74, 78], [78, 82, 62, 66]], up = [[12, 26, 8, 22], [22, 38, 18, 34]];
  const SK = {
    bullEngulf: dn.concat([[62, 66, 48, 52], [46, 74, 42, 70]]), bearEngulf: up.concat([[38, 52, 34, 48], [54, 58, 26, 30]]),
    morningStar: dn.concat([[64, 68, 34, 38], [30, 38, 24, 32], [38, 66, 36, 62]]), eveningStar: up.concat([[36, 66, 32, 62], [70, 78, 64, 68], [62, 64, 34, 38]]),
    hammer: dn.concat([[56, 60, 18, 60]]), hanging: up.concat([[60, 64, 22, 64]]), invHammer: dn.concat([[34, 72, 32, 40]]), shooting: up.concat([[56, 94, 48, 50]]),
    piercing: dn.concat([[66, 70, 32, 36], [28, 60, 24, 56]]), darkCloud: up.concat([[36, 68, 32, 64], [72, 76, 40, 44]]),
    soldiers: [[10, 34, 8, 32], [28, 58, 26, 56], [52, 84, 50, 82]], crows: [[90, 92, 66, 68], [72, 74, 42, 44], [48, 50, 16, 18]],
    haramiBull: dn.concat([[66, 70, 24, 28], [38, 50, 34, 46]]), haramiBear: up.concat([[30, 76, 28, 72], [62, 66, 50, 54]]),
    insideUp: dn.concat([[66, 70, 26, 30], [38, 50, 34, 46], [46, 80, 44, 76]]), insideDown: up.concat([[30, 74, 28, 70], [62, 66, 50, 54], [54, 58, 20, 24]]),
    dragonfly: dn.concat([[58, 60, 20, 58]]), gravestone: up.concat([[42, 82, 40, 42]]), tweezerB: dn.concat([[60, 64, 24, 30], [30, 60, 24, 54]]), tweezerT: up.concat([[42, 78, 38, 72], [72, 78, 40, 46]]),
    maruBull: [[14, 26, 10, 22], [22, 32, 18, 28], [28, 88, 28, 88]], maruBear: [[86, 90, 74, 78], [78, 82, 68, 72], [72, 72, 12, 12]],
    vcp: { p: [[0, 20], [22, 82], [34, 46], [48, 82], [58, 62], [70, 82], [77, 73], [84, 82], [100, 100]], l: 82 }, cupHandle: { p: [[0, 84], [8, 60], [18, 38], [30, 26], [42, 28], [54, 44], [64, 68], [70, 84], [78, 68], [84, 72], [100, 100]], l: 84 },
    flatBase: { p: [[0, 10], [26, 78], [36, 66], [46, 78], [56, 67], [66, 77], [76, 68], [84, 78], [100, 100]], l: 78 }, bullFlag: { p: [[0, 10], [34, 88], [44, 74], [52, 82], [62, 66], [70, 74], [78, 62], [100, 100]], l: 74 },
    highFlag: { p: [[0, 4], [46, 90], [56, 78], [64, 86], [72, 76], [80, 86], [100, 100]], l: 88 }, ascTri: { p: [[0, 20], [16, 78], [30, 36], [44, 78], [56, 52], [68, 78], [78, 64], [100, 100]], l: 78 },
    symTriUp: { p: [[0, 10], [14, 88], [30, 26], [46, 74], [58, 42], [68, 62], [76, 52], [100, 96]], l: 64 }, fallWedge: { p: [[0, 98], [14, 50], [26, 76], [42, 28], [52, 52], [64, 16], [74, 34], [100, 82]], l: 38 },
    rectUp: { p: [[0, 20], [14, 76], [28, 36], [42, 76], [56, 36], [70, 76], [80, 52], [100, 100]], l: 76 }, dblBottom: { p: [[0, 96], [26, 18], [48, 62], [70, 18], [100, 92]], l: 62 }, triBottom: { p: [[0, 96], [18, 18], [32, 60], [46, 18], [60, 60], [74, 18], [100, 92]], l: 60 },
    invHS: { p: [[0, 96], [18, 38], [32, 64], [50, 10], [68, 64], [80, 38], [100, 94]], l: 64 }, bearFlag: { p: [[0, 92], [34, 14], [44, 28], [52, 20], [62, 36], [70, 28], [78, 40], [100, 2]], l: 28 },
    descTri: { p: [[0, 82], [16, 24], [30, 66], [44, 24], [56, 50], [68, 24], [78, 38], [100, 2]], l: 24 }, symTriDown: { p: [[0, 92], [14, 14], [30, 76], [46, 28], [58, 60], [68, 40], [76, 50], [100, 6]], l: 38 },
    riseWedge: { p: [[0, 4], [14, 52], [26, 26], [42, 74], [52, 50], [64, 86], [74, 68], [100, 20]], l: 64 }, rectDown: { p: [[0, 82], [14, 26], [28, 66], [42, 26], [56, 66], [70, 26], [80, 50], [100, 2]], l: 26 },
    dblTop: { p: [[0, 6], [26, 84], [48, 40], [70, 84], [100, 10]], l: 40 }, triTop: { p: [[0, 6], [18, 84], [32, 42], [46, 84], [60, 42], [74, 84], [100, 10]], l: 42 }, headShoulders: { p: [[0, 6], [18, 64], [32, 38], [50, 92], [68, 38], [80, 64], [100, 8]], l: 38 },
  };
  function sketch(id) {
    const s = SK[id];
    if (!s) return '';
    const Y = (v) => (4 + (100 - v) * 0.56).toFixed(1);
    let b = '';
    if (Array.isArray(s)) {
      const w = 116 / s.length;
      s.forEach(function (c, i) { const x = 2 + (i + 0.5) * w, u = c[3] >= c[0], y1 = Y(Math.max(c[0], c[3])), h = Math.max(1.5, Math.abs(c[3] - c[0]) * 0.56); b += '<g class="' + (u ? 'up' : 'down') + '"><path d="M' + x.toFixed(1) + ' ' + Y(c[1]) + 'V' + Y(c[2]) + '"/><rect x="' + (x - 6.5).toFixed(1) + '" y="' + y1 + '" width="13" height="' + h.toFixed(1) + '" rx="1"/></g>'; });
    } else {
      b = '<path class="lv" d="M4 ' + Y(s.l) + 'H116"/><path class="ln" d="M' + s.p.map((q) => (4 + q[0] * 1.12).toFixed(1) + ' ' + Y(q[1])).join('L') + '"/>';
    }
    return '<svg class="prt-sk" viewBox="0 0 120 64" width="120" height="64" role="img" aria-label="Hình minh họa">' + b + '</svg>';
  }

  const QG = { price: 'price', candle: 'candle', brk: 'flow', vol: 'flow' };
  let cache = null;
  function all() {
    if (cache) return cache;
    cache = T.map((t) => ({ id: t[0], g: t[1], name: t[2], aka: t[3], text: t[4], more: t[5] || '', link: t[6] || null, quiz: t[7] || null }));
    const P = VST.patterns;
    if (P) P.LIST.forEach((p) => cache.push({ id: 'p-' + p.id, g: 'pat', name: p.label, aka: (P.GROUPS.find((g) => g.id === p.group) || {}).label + (p.dir > 0 ? ' báo tăng' : ' báo giảm') + (p.rev ? ' đảo chiều' : ''), text: p.desc, more: p.dir > 0 ? 'Báo tăng.' : 'Báo giảm.', dir: p.dir, link: ['patterns.html', 'Quét tìm mã'], quiz: QG[p.group] ? { kind: 'pattern', ids: [p.id] } : null, sk: SK[p.id] ? p.id : null }));
    return cache;
  }
  const plain = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/\s+/g, ' ').trim();
  function search(q, group) {
    const s = plain(q), l = all().filter((t) => !group || t.g === group);
    if (!s) return l;
    const out = [];
    l.forEach(function (t, i) {
      const n = plain(t.name), a = plain(t.aka), x = plain(t.text + ' ' + t.more), w = s.split(' ');
      const nk = n.replace(/[^a-z0-9]+/g, ''), sk = s.replace(/[^a-z0-9]+/g, ''); // "pe" khớp "P/E", "t2" khớp "T+2"
      // Mã mục hoặc chữ viết tắt trong ngoặc khớp đúng ("ma" → Đường trung bình (MA), "cw" → Chứng quyền (CW)) cũng lên đầu;
      // rồi tên có đúng cả từ đó; cùng mức thì giữ thứ tự danh sách ("bollinger" → Dải Bollinger rồi Bollinger %B).
      const abbr = (t.name.match(/\(([^)]+)\)/) || [])[1], words = ' ' + n.replace(/[^a-z0-9%+]+/g, ' ') + ' ';
      const r = n === s || (sk && nk === sk) || t.id === s || (abbr && plain(abbr) === s) ? 0 : words.indexOf(' ' + s + ' ') >= 0 ? 1 : n.indexOf(s) === 0 ? 1 : (' ' + n + ' ' + a).indexOf(' ' + s) >= 0 ? 2 : n.indexOf(s) >= 0 || a.indexOf(s) >= 0 ? 3 : w.every((y) => (n + ' ' + a).indexOf(y) >= 0) ? 4 : s.length > 2 && x.indexOf(s) >= 0 ? 5 : -1;
      if (r >= 0) out.push([r, i, t]);
    });
    return out.sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((q2) => q2[2]);
  }
  const get = (id) => all().find((t) => t.id === id) || null;

  VST.practiceTerms = { GROUPS: GROUPS, all: all, search: search, get: get, sketch: sketch, plain: plain, SK: SK };
  if (typeof module !== 'undefined' && module.exports) module.exports = VST.practiceTerms;
})(typeof window !== 'undefined' ? window : globalThis);
