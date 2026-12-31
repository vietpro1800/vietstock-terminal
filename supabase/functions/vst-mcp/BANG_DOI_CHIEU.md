# Chức năng web và công cụ của Jarvis

Tệp này sinh từ `coverage.json` bằng `node tools/mcp_coverage.js`, đừng sửa tay. Mỗi khối số liệu, phân tích của web phải có một công cụ đọc được, hoặc ghi rõ vì sao không.

## Tổng quan (`overview.html`)

| Chức năng web | Công cụ |
|---|---|
| Chào bạn | `thi_truong` mục `do_rong` |
| Giá và thông tin mã | `gia_dinh_gia` |
| Dòng tiền trong phiên | `ho_so_ma` mục `dong_tien` |
| Biểu đồ giá | `doc_nen` |
| Sợ hãi & Tham lam của mã | `so_hai_tham_lam` |
| Dải định giá | `dai_dinh_gia` |
| Mẫu hình kỹ thuật | `phan_tich_ma` mục `mau_hinh` |
| Hiệu suất | `ho_so_ma` mục `rui_ro` |
| Biên độ giá | `ho_so_ma` mục `rui_ro` |
| Chỉ số cơ bản | `gia_dinh_gia`, `ket_qua_quy` |
| Cùng ngành | `ho_so_ma` mục `cung_nganh` |
| Bông tuyết cơ bản | `ho_so_ma` mục `bong_tuyet` |
| Chứng quyền | `chung_quyen` |
| Hội chẩn kỹ thuật | `chi_bao_ky_thuat` |
| Khối ngoại | `ho_so_ma` mục `khoi_ngoai`, `thi_truong` mục `khoi_ngoai` |
| Vòng quay vốn hóa | `ho_so_ma` mục `vong_quay`, `thi_truong` mục `vong_quay` |
| Sổ lệnh | `ho_so_ma` mục `so_lenh` |
| Tín hiệu chiến lược | `ho_so_ma` mục `tin_hieu` |
| Lãnh đạo, cổ đông lớn mua bán | `ho_so_ma` mục `lanh_dao`, `ho_so_ma` mục `co_dong`, `thi_truong` mục `lanh_dao` |
| Tin tức | `ho_so_ma` mục `tin_tuc` |
| Nhiệt kế thị trường | `thi_truong` mục `nhiet_ke` |
| Bản tin thị trường | `ban_tin` mục `phien`, `ban_tin` mục `tuan_nay`, `ban_tin` mục `truoc_phien`, `ban_tin` mục `bao_cao` |
| Sợ hãi & Tham lam | `so_hai_tham_lam` |
| Dải định giá VN-Index | `dai_dinh_gia` |
| Độ rộng thị trường | `thi_truong` mục `do_rong` |
| Tác động chỉ số | `thi_truong` mục `tac_dong`, `ho_so_ma` mục `tac_dong` |
| Mã trên đường MA | `thi_truong` mục `ma_tren_ma` |
| Nhịp thị trường | `thi_truong` mục `nhip` |
| Độ rộng nâng cao | `thi_truong` mục `do_rong_nang_cao` |
| Sức mạnh giá RS | `thi_truong` mục `suc_manh_gia`, `ho_so_ma` mục `suc_manh_gia` |
| Tiền vào / ra theo ngành | `thi_truong` mục `dong_tien_nganh` |
| Dòng tiền theo ngành | `thi_truong` mục `ban_do_nhiet` |
| Radar | `trong_phien` mục `radar` |
| Tin thị trường | `thi_truong` mục `tin_tuc` |
| Nổi bật phiên | `thi_truong` mục `noi_bat` |
| Báo cáo mã 1 trang | `ho_so_ma` mục `bao_cao` |
| Báo cáo kỹ thuật VN-Index | `chi_bao_ky_thuat`, `thi_truong` mục `do_rong`, `thi_truong` mục `do_rong_nang_cao`, `thi_truong` mục `tac_dong`, `thi_truong` mục `dong_tien_nganh`, `thi_truong` mục `khoi_ngoai`, `thi_truong` mục `nhiet_ke`, `so_hai_tham_lam`, `dai_dinh_gia` |
| Sự kiện doanh nghiệp | `thi_truong` mục `su_kien`, `ho_so_ma` mục `su_kien` |
| Ghi chú mã | `cua_toi` mục `ghi_chu` |
| Thông báo gần đây | `cua_toi` mục `thong_bao` |
| Bản tin động (thị trường, một mã) | `ban_tin`, `ho_so_ma` |

## Đồ thị kỹ thuật (`dashboard.html`)

| Chức năng web | Công cụ |
|---|---|
| Danh mục theo dõi | `cua_toi` mục `theo_doi` |
| Phân tích | `chi_bao_ky_thuat` |
| Cơ bản | `ho_so_ma` mục `bong_tuyet` |
| Thảo luận | Không có: lời bình luận của người dùng web, không phải số liệu |
| Tin tức | `ho_so_ma` mục `tin_tuc` |
| Ý kiến Jarvis | `doc_y_kien`, `luu_y_kien` |
| Nến mọi khung, mọi thị trường | `doc_nen` |
| 124 chỉ báo | `chi_bao_ky_thuat` |
| AI Art và kết quả đã đo | `phan_tich_ma` mục `ai_art` |
| Vẽ lên đồ thị | `ve_do_thi`, `doc_net_ve`, `xoa_net_cu` |
| Cổ tức, chia tách, đại hội trên đồ thị | `ho_so_ma` mục `su_kien` |
| Điểm mua Quant trên đồ thị | `phan_tich_ma` mục `kiem_truoc_khi_mua` |
| Chiến lược trên biểu đồ | `chay_chien_luoc` mục `chay` |
| Cảnh báo theo chỉ báo | `cua_toi` mục `canh_bao` |
| Vị thế mua / bán | `tinh_toan` mục `khoi_luong_lenh` |

## Bảng giá (`priceboard.html`)

| Chức năng web | Công cụ |
|---|---|
| Giao dịch thỏa thuận | `thi_truong` mục `thoa_thuan` |
| Bảng giá theo nhóm | `thi_truong` mục `bang_gia` |
| Hộp chi tiết mã | `ho_so_ma` mục `so_lenh`, `ho_so_ma` mục `khoi_ngoai` |

## Bản đồ dòng tiền (`heatmap.html`)

| Chức năng web | Công cụ |
|---|---|
| Ô ngành | `thi_truong` mục `ban_do_nhiet` |
| Khối ngoại theo ngành | `thi_truong` mục `khoi_ngoai`, `trong_phien` mục `tien_dang_vao` |
| Tiền đang vào | `trong_phien` mục `tien_dang_vao` |
| Bản đồ nhiệt — từng mã | `thi_truong` mục `ban_do_nhiet` |

## Xếp hạng cơ bản (`powerrank.html`)

| Chức năng web | Công cụ |
|---|---|
| Dữ liệu | Không có: nơi nạp file FiinPro |
| Bảng xếp hạng | `xep_hang_co_ban` |
| Đánh giá | `xep_hang_co_ban` mục `tong_quan` |
| Định giá cơ bản | `xep_hang_co_ban` mục `tong_quan`, `xep_hang_co_ban` mục `chiet_khau_dong_tien` |
| Hồ sơ doanh nghiệp | `xep_hang_co_ban` mục `tai_chinh`, `xep_hang_co_ban` mục `chat_luong_tai_san`, `xep_hang_co_ban` mục `cung_nganh`, `xep_hang_co_ban` mục `co_dong_khoi_ngoai` |
| Báo cáo kỹ thuật | `ho_so_ma` mục `bao_cao`, `chi_bao_ky_thuat` |
| Bộ lọc, so sánh mã | `xep_hang_co_ban` |
| Báo cáo kỹ thuật cho mã chưa có xếp hạng | `ho_so_ma` mục `bao_cao`, `chi_bao_ky_thuat`, `gia_dinh_gia` |
| Nền cơ bản công ty chứng khoán | `ket_qua_quy` |
| Báo cáo VN-Index, VN30, UPCoM | `chi_bao_ky_thuat`, `thi_truong` mục `do_rong`, `thi_truong` mục `do_rong_nang_cao`, `thi_truong` mục `tac_dong`, `thi_truong` mục `dong_tien_nganh`, `thi_truong` mục `khoi_ngoai`, `thi_truong` mục `nhiet_ke`, `so_hai_tham_lam`, `dai_dinh_gia` |

## RRG (`rrg.html`)

| Chức năng web | Công cụ |
|---|---|
| Sức mạnh tương đối các ngành | `thi_truong` mục `rrg` |
| Bảng xếp hạng | `thi_truong` mục `rrg` |

## Quant (`quant.html`)

| Chức năng web | Công cụ |
|---|---|
| Chiến lược nổi tiếng | `chay_chien_luoc` mục `danh_sach` |
| Tạo chiến lược | `chay_chien_luoc` mục `chay` |
| Kết quả backtest | `chay_chien_luoc` mục `chay` |
| Kết quả | `chay_chien_luoc` mục `chay` |
| Đường vốn | `chay_chien_luoc` mục `chay` |
| Sụt giảm từ đỉnh | `chay_chien_luoc` mục `chay` |
| Lợi nhuận theo năm | `chay_chien_luoc` mục `chay` |
| Giao dịch | `chay_chien_luoc` mục `chay` |
| Kiểm chứng độ tin cậy | `chay_chien_luoc` mục `chay` |
| Xếp hạng chiến lược | `chay_chien_luoc` mục `xep_hang` |
| Xoay vòng nhân tố | `chay_chien_luoc` mục `xoay_vong` |
| Kết quả xoay vòng | `chay_chien_luoc` mục `xoay_vong` |
| Danh mục top 10 hôm nay | `chay_chien_luoc` mục `xoay_vong` |
| Các lần đổi danh mục gần đây | `chay_chien_luoc` mục `xoay_vong` |
| Thiết lập cảnh báo | `chay_chien_luoc` mục `bao_hieu` |
| Tín hiệu Mua/Bán | `chay_chien_luoc` mục `bao_hieu` |
| Cảnh báo giá | `cua_toi` mục `canh_bao` |
| Chiến lược đã lưu | `cua_toi` mục `chien_luoc`, `cua_toi` mục `chay_chien_luoc`, `cua_toi` mục `chay_chung` |
| Tín hiệu hôm nay | `chay_chien_luoc` mục `chay` |
| Mã đang báo điểm mua | `diem_mua` mục `hom_nay` |
| Mua gì ngày mai | `diem_mua` mục `ngay_mai` |
| Tiêu chí lọc | `loc_ma` |
| Lọc bằng công thức tự viết | `chay_chien_luoc` mục `loc_cong_thuc` |
| Tối ưu tham số | `chay_chien_luoc` mục `toi_uu` |
| Chạy chung nhiều chiến lược | `chay_chien_luoc` mục `chay_chung` |
| Sổ điểm mua đã báo | `diem_mua` mục `so_diem_mua` |
| Chiến lược đã lưu đang báo gì | `cua_toi` mục `tin_hieu_chien_luoc` |
| Bộ lọc đã lưu | `cua_toi` mục `bo_loc` |
| Đo báo trong phiên | Không có: cần nến 15 phút sáu tháng của cả rổ, quá nặng cho một lượt hỏi; bấm nút Đo trên trang |

## Quét mẫu hình (`patterns.html`)

| Chức năng web | Công cụ |
|---|---|
| Bộ lọc | `mau_hinh` mục `tin_hieu` |
| Mẫu nào hiệu quả | `mau_hinh` mục `thong_ke` |
| Chạy thử | `mau_hinh` mục `chay_thu` |

## Phòng phân tích (`lab.html`)

| Chức năng web | Công cụ |
|---|---|
| Khám nhanh | `phan_tich_ma` mục `kham_nhanh` |
| Kiểm trước khi mua | `phan_tich_ma` mục `kiem_truoc_khi_mua` |
| Mùa vụ | `phan_tich_ma` mục `mua_vu` |
| Tương quan | `phan_tich_nhieu_ma` mục `tuong_quan` |
| Tối ưu danh mục | `phan_tich_nhieu_ma` mục `toi_uu_danh_muc` |
| Định giá | `phan_tich_ma` mục `dinh_gia` |
| Vị thế & rủi ro | `tinh_toan` mục `khoi_luong_lenh`, `tinh_toan` mục `chuoi_lenh`, `tinh_toan` mục `gia_von`, `tinh_toan` mục `ky_quy` |
| Tích sản & lãi kép | `tinh_toan` mục `tich_san`, `tinh_toan` mục `lai_kep` |
| Rồi sao nữa? | `phan_tich_ma` mục `roi_sao_nua` |
| Lịch sử lặp lại | `phan_tich_ma` mục `lich_su_lap_lai` |
| Hồ sơ rủi ro | `phan_tich_ma` mục `ho_so_rui_ro` |
| Cặp mã | `phan_tich_nhieu_ma` mục `cap_ma` |
| Đua tài sản | `phan_tich_nhieu_ma` mục `dua_tai_san` |
| Trong phiên | `phan_tich_ma` mục `trong_phien` |
| Vì sao tăng giảm? | `phan_tich_ma` mục `vi_sao` |
| Đêm qua thế giới | `phan_tich_ma` mục `dem_qua` |
| Phân bổ tài sản | `phan_tich_nhieu_ma` mục `phan_bo_tai_san` |
| Kênh giá dài hạn | `phan_tich_ma` mục `kenh_dai_han` |
| Đáy thị trường | `thi_truong` mục `day_lon` |

## Chứng quyền & Phái sinh (`warrants.html`)

| Chức năng web | Công cụ |
|---|---|
| Cổ phiếu sẽ đi tới đâu? | `chung_quyen_phan_tich` mục `theo_nhan_dinh` |
| Xếp hạng | `chung_quyen_phan_tich` mục `theo_nhan_dinh` |
| Mua chứng quyền kiểu nào thì có lãi? | `chung_quyen_phan_tich` mục `kiem_chung` |
| Đạt điều kiện hôm nay | `chung_quyen_phan_tich` mục `kiem_chung` |
| Kết quả đo | `chung_quyen_phan_tich` mục `kiem_chung` |
| Hợp đồng tương lai VN30 | `phai_sinh` |
| Basis VN30F1M − VN30 | `phai_sinh` |
| Chọn một chiến lược | `chay_chien_luoc` mục `phai_sinh` |
| Cập nhật số liệu | Không có: nơi chủ web dán bảng, máy chủ tự lấy từ VNDirect |
| Bản tin chứng quyền và phái sinh | `ban_tin_cw` |
| Bảng chứng quyền, chi tiết một mã | `chung_quyen`, `chung_quyen_phan_tich` mục `kich_ban` |
| Thói quen giá, ngày đáo hạn | `chung_quyen_phan_tich` mục `thoi_quen`, `chung_quyen_phan_tich` mục `dao_han` |
| Lãi lỗ, số hợp đồng, phòng hộ | `chung_quyen_phan_tich` mục `lai_lo`, `chung_quyen_phan_tich` mục `so_hop_dong`, `chung_quyen_phan_tich` mục `phong_ho` |

## Danh mục giả lập (`paper.html`)

| Chức năng web | Công cụ |
|---|---|
| Danh mục của tôi | `danh_muc_gia_lap` |
| Tạo danh mục giả lập | Không có: nút tạo, Jarvis chỉ đọc |
| Giải đấu | Không có: không làm theo ý chủ web |
| Bảng xếp hạng | Không có: thuộc Giải đấu |
| Ghi lệnh | Không có: Nhật ký lệnh, không làm theo ý chủ web |

## Đọc báo (`reader.html`)

| Chức năng web | Công cụ |
|---|---|
| Tin các báo | `doc_bao` |

## Vĩ mô (`macro.html`)

| Chức năng web | Công cụ |
|---|---|
| Lịch kinh tế | `lich_kinh_te` |
| Tin vĩ mô nóng | `doc_bao` |
| Số liệu vĩ mô | `vi_mo_the_gioi` |
| Giá hàng hóa và cước tàu biển | `hang_hoa` |
| Chi tiết | `hang_hoa` |
| Kinh tế Việt Nam theo tháng | `vi_mo_viet_nam` |
| Nhiệt kế kinh tế | `vi_mo_viet_nam` |
| Ước tính 6 tháng tới | `vi_mo_viet_nam` |
| CPI tháng tới và kịch bản | `vi_mo_viet_nam` |
| Sản xuất công nghiệp theo ngành | `vi_mo_viet_nam` |
| CPI và lạm phát cơ bản | `vi_mo_viet_nam` |
| CPI theo nhóm hàng | `vi_mo_viet_nam` |
| Xuất nhập khẩu hàng hóa | `vi_mo_viet_nam` |
| Mặt hàng chủ lực | `vi_mo_viet_nam` |
| Bán lẻ hàng hóa và dịch vụ | `vi_mo_viet_nam` |
| Khách quốc tế | `vi_mo_viet_nam` |
| Giải ngân đầu tư công | `vi_mo_viet_nam` |
| Vốn FDI | `vi_mo_viet_nam` |
| Tóm tắt | `vi_mo_viet_nam` |
| Thị trường tài chính Việt Nam | `vi_mo_viet_nam` |
| Số năm (World Bank) | `vi_mo_the_gioi` |
| Baltic Dry | Không có: chỉ xem qua khung nhúng của TradingView, chủ sở hữu không cho đọc số ra |

## Forex & Vàng (`forex.html`)

| Chức năng web | Công cụ |
|---|---|
| Ô tỷ giá chính, DXY, USD/VND | `thi_truong_the_gioi` mục `forex/ty_gia` |
| Bảng tỷ giá | `thi_truong_the_gioi` mục `forex/ty_gia` |
| Sức mạnh tiền tệ | `thi_truong_the_gioi` mục `forex/suc_manh` |
| Phiên giao dịch | `thi_truong_the_gioi` mục `forex/phien` |
| Bản đồ nhiệt tỷ giá chéo | `thi_truong_the_gioi` mục `forex/suc_manh` |
| Tương quan 60 phiên | `thi_truong_the_gioi` mục `forex/tuong_quan` |
| Vàng | `thi_truong_the_gioi` mục `forex/vang` |
| Lãi suất ngân hàng trung ương | `thi_truong_the_gioi` mục `forex/lai_suat` |
| Quỹ lớn đang mua hay bán | `thi_truong_the_gioi` mục `forex/vi_the_quy` |
| Bạc và tỷ lệ vàng / bạc | `thi_truong_the_gioi` mục `forex/kim_loai` |
| Lịch kinh tế tuần | `thi_truong_the_gioi` mục `forex/lich` |
| Cặp nào đang biến động mạnh | `thi_truong_the_gioi` mục `forex/bien_dong` |
| Công cụ | `tinh_toan` mục `khoi_luong_lenh`, `cua_toi` mục `canh_bao` |
| Tin Forex & Vàng | `thi_truong_the_gioi` mục `forex/tin_tuc` |
| Chi tiết cặp, báo cáo 1 trang | `ho_so_the_gioi` mục `so_lieu`, `ho_so_the_gioi` mục `bao_cao` |

## Quant Forex & Vàng (`fx-quant.html`)

| Chức năng web | Công cụ |
|---|---|
| Chiến lược nổi tiếng | `chay_chien_luoc` mục `danh_sach` |
| Tạo chiến lược | `chay_chien_luoc` mục `chay` |
| Kết quả backtest | `chay_chien_luoc` mục `chay` |
| Kết quả | `chay_chien_luoc` mục `chay` |
| Đường vốn | `chay_chien_luoc` mục `chay` |
| Sụt giảm từ đỉnh | `chay_chien_luoc` mục `chay` |
| Lợi nhuận theo năm | `chay_chien_luoc` mục `chay` |
| Giao dịch | `chay_chien_luoc` mục `chay` |
| Kiểm chứng độ tin cậy | `chay_chien_luoc` mục `chay` |
| Xếp hạng chiến lược | `chay_chien_luoc` mục `xep_hang` |
| Xoay vòng nhân tố | `chay_chien_luoc` mục `xoay_vong` |
| Kết quả xoay vòng | `chay_chien_luoc` mục `xoay_vong` |
| Danh mục top 10 hôm nay | `chay_chien_luoc` mục `xoay_vong` |
| Các lần đổi danh mục gần đây | `chay_chien_luoc` mục `xoay_vong` |
| Thiết lập cảnh báo | `chay_chien_luoc` mục `bao_hieu` |
| Tín hiệu Mua/Bán | `chay_chien_luoc` mục `bao_hieu` |
| Cảnh báo giá | `cua_toi` mục `canh_bao` |
| Chiến lược đã lưu | `cua_toi` mục `chien_luoc`, `cua_toi` mục `chay_chien_luoc`, `cua_toi` mục `chay_chung` |
| Tín hiệu hôm nay | `chay_chien_luoc` mục `chay` |
| Thiết lập | `chay_chien_luoc` mục `chay` |
| Tối ưu tham số | `chay_chien_luoc` mục `toi_uu` |
| Lợi nhuận theo tháng | `chay_chien_luoc` mục `chay` |
| Điểm mua / bán | `chay_chien_luoc` mục `chay` |
| Tiêu chí lọc | `thi_truong_the_gioi` mục `forex/bo_loc` |

## Quét mẫu hình Forex & Vàng (`fx-patterns.html`)

| Chức năng web | Công cụ |
|---|---|
| Bộ lọc | `thi_truong_the_gioi` mục `forex/mau_hinh` |

## Crypto (`crypto.html`)

| Chức năng web | Công cụ |
|---|---|
| Thị trường tiền mã hóa | `thi_truong_the_gioi` mục `coin/tong_quan` |
| Chỉ số Sợ hãi & Tham lam | `thi_truong_the_gioi` mục `coin/tong_quan` |
| Top 100 theo vốn hóa | `thi_truong_the_gioi` mục `coin/bang_gia` |
| Tăng / giảm mạnh 24 giờ | `thi_truong_the_gioi` mục `coin/noi_bat` |
| Đang được quan tâm | `thi_truong_the_gioi` mục `coin/noi_bat` |
| Bản đồ nhiệt | `thi_truong_the_gioi` mục `coin/bang_gia` |
| Quy đổi | `thi_truong_the_gioi` mục `coin/bang_gia`, `vi_mo_viet_nam` |
| Mùa altcoin | `thi_truong_the_gioi` mục `coin/mua_altcoin` |
| Độ rộng thị trường coin | `thi_truong_the_gioi` mục `coin/do_rong_nang_cao` |
| Phái sinh (hợp đồng vĩnh cửu) | `thi_truong_the_gioi` mục `coin/phai_sinh` |
| Thanh lý lệnh vay | `thi_truong_the_gioi` mục `coin/thanh_ly` |
| Quyền chọn Bitcoin, Ethereum | `thi_truong_the_gioi` mục `coin/quyen_chon` |
| Tiền đang vào hay ra | `thi_truong_the_gioi` mục `coin/tien_vao_ra` |
| Chu kỳ Bitcoin | `thi_truong_the_gioi` mục `coin/chu_ky` |
| Tin tiền mã hóa | `thi_truong_the_gioi` mục `coin/tin_tuc` |
| Chi tiết coin, báo cáo 1 trang | `ho_so_the_gioi` mục `so_lieu`, `ho_so_the_gioi` mục `bao_cao` |

## Quant Crypto (`cr-quant.html`)

| Chức năng web | Công cụ |
|---|---|
| Chiến lược nổi tiếng | `chay_chien_luoc` mục `danh_sach` |
| Tạo chiến lược | `chay_chien_luoc` mục `chay` |
| Kết quả backtest | `chay_chien_luoc` mục `chay` |
| Kết quả | `chay_chien_luoc` mục `chay` |
| Đường vốn | `chay_chien_luoc` mục `chay` |
| Sụt giảm từ đỉnh | `chay_chien_luoc` mục `chay` |
| Lợi nhuận theo năm | `chay_chien_luoc` mục `chay` |
| Giao dịch | `chay_chien_luoc` mục `chay` |
| Kiểm chứng độ tin cậy | `chay_chien_luoc` mục `chay` |
| Xếp hạng chiến lược | `chay_chien_luoc` mục `xep_hang` |
| Xoay vòng nhân tố | `chay_chien_luoc` mục `xoay_vong` |
| Kết quả xoay vòng | `chay_chien_luoc` mục `xoay_vong` |
| Danh mục top 10 hôm nay | `chay_chien_luoc` mục `xoay_vong` |
| Các lần đổi danh mục gần đây | `chay_chien_luoc` mục `xoay_vong` |
| Thiết lập cảnh báo | `chay_chien_luoc` mục `bao_hieu` |
| Tín hiệu Mua/Bán | `chay_chien_luoc` mục `bao_hieu` |
| Cảnh báo giá | `cua_toi` mục `canh_bao` |
| Chiến lược đã lưu | `cua_toi` mục `chien_luoc`, `cua_toi` mục `chay_chien_luoc`, `cua_toi` mục `chay_chung` |
| Tín hiệu hôm nay | `chay_chien_luoc` mục `chay` |
| Thiết lập | `chay_chien_luoc` mục `chay` |
| Tối ưu tham số | `chay_chien_luoc` mục `toi_uu` |
| Lợi nhuận theo tháng | `chay_chien_luoc` mục `chay` |
| Điểm mua / bán | `chay_chien_luoc` mục `chay` |
| Lọc coin | `thi_truong_the_gioi` mục `coin/bo_loc` |

## Quét mẫu hình Crypto (`cr-patterns.html`)

| Chức năng web | Công cụ |
|---|---|
| Bộ lọc | `thi_truong_the_gioi` mục `coin/mau_hinh` |

## Thị Trường Mỹ (`us.html`)

| Chức năng web | Công cụ |
|---|---|
| Phố Wall hôm nay | `thi_truong_the_gioi` mục `my/tong_quan` |
| Ô chỉ số chính | `thi_truong_the_gioi` mục `my/tong_quan` |
| Diễn biến chỉ số | `doc_nen` |
| Độ rộng thị trường | `thi_truong_the_gioi` mục `my/tong_quan` |
| Nhiệt kế thị trường Mỹ | `thi_truong_the_gioi` mục `my/nhiet_ke` |
| Nhịp thị trường | `thi_truong_the_gioi` mục `my/nhip` |
| Hiệu suất 11 ngành | `thi_truong_the_gioi` mục `my/nganh` |
| Cổ phiếu nổi bật | `thi_truong_the_gioi` mục `my/noi_bat` |
| Lịch báo cáo lợi nhuận | Không có: khung nhúng của Regards of Wallstreet, không cho đọc số ra |
| Danh mục theo dõi | `cua_toi` mục `theo_doi` |
| Cảnh báo giá | `cua_toi` mục `canh_bao` |
| Độ rộng nâng cao | `thi_truong_the_gioi` mục `my/do_rong_nang_cao` |
| Sức mạnh giá RS | `thi_truong_the_gioi` mục `my/suc_manh_gia` |
| Tin chứng khoán Mỹ | `thi_truong_the_gioi` mục `my/tin_tuc` |
| Giá và thông tin mã | `ho_so_the_gioi` mục `so_lieu` |
| Diễn biến giá | `doc_nen` |
| Mẫu hình kỹ thuật | `phan_tich_ma` mục `mau_hinh` |
| Số liệu chính | `ho_so_the_gioi` mục `so_lieu` |
| Kết quả kinh doanh | `ho_so_the_gioi` mục `ket_qua_kinh_doanh` |
| Lãnh đạo mua bán | `ho_so_the_gioi` mục `lanh_dao` |
| Hội chẩn kỹ thuật | `ho_so_the_gioi` mục `hoi_chan` |
| Cùng ngành | `ho_so_the_gioi` mục `cung_nganh` |
| Tin liên quan | `ho_so_the_gioi` mục `tin_tuc` |
| Báo cáo 1 trang | `ho_so_the_gioi` mục `bao_cao` |

## Bản đồ nhiệt Mỹ (`us-heatmap.html`)

| Chức năng web | Công cụ |
|---|---|
| Bản đồ nhiệt Mỹ — S&P 500, Nasdaq 100 | `thi_truong_the_gioi` mục `my/nganh`, `thi_truong_the_gioi` mục `my/noi_bat` |

## RRG Mỹ (`us-rrg.html`)

| Chức năng web | Công cụ |
|---|---|
| Sức mạnh tương đối các ngành | `thi_truong_the_gioi` mục `my/rrg` |
| Bảng xếp hạng | `thi_truong_the_gioi` mục `my/rrg` |

## Quant Thị Trường Mỹ (`us-quant.html`)

| Chức năng web | Công cụ |
|---|---|
| Chiến lược nổi tiếng | `chay_chien_luoc` mục `danh_sach` |
| Tạo chiến lược | `chay_chien_luoc` mục `chay` |
| Kết quả backtest | `chay_chien_luoc` mục `chay` |
| Kết quả | `chay_chien_luoc` mục `chay` |
| Đường vốn | `chay_chien_luoc` mục `chay` |
| Sụt giảm từ đỉnh | `chay_chien_luoc` mục `chay` |
| Lợi nhuận theo năm | `chay_chien_luoc` mục `chay` |
| Giao dịch | `chay_chien_luoc` mục `chay` |
| Kiểm chứng độ tin cậy | `chay_chien_luoc` mục `chay` |
| Xếp hạng chiến lược | `chay_chien_luoc` mục `xep_hang` |
| Xoay vòng nhân tố | `chay_chien_luoc` mục `xoay_vong` |
| Kết quả xoay vòng | `chay_chien_luoc` mục `xoay_vong` |
| Danh mục top 10 hôm nay | `chay_chien_luoc` mục `xoay_vong` |
| Các lần đổi danh mục gần đây | `chay_chien_luoc` mục `xoay_vong` |
| Thiết lập cảnh báo | `chay_chien_luoc` mục `bao_hieu` |
| Tín hiệu Mua/Bán | `chay_chien_luoc` mục `bao_hieu` |
| Cảnh báo giá | `cua_toi` mục `canh_bao` |
| Chiến lược đã lưu | `cua_toi` mục `chien_luoc`, `cua_toi` mục `chay_chien_luoc`, `cua_toi` mục `chay_chung` |
| Tín hiệu hôm nay | `chay_chien_luoc` mục `chay` |
| Tiêu chí lọc | `thi_truong_the_gioi` mục `my/bo_loc` |

## Quét mẫu hình Mỹ (`us-patterns.html`)

| Chức năng web | Công cụ |
|---|---|
| Bộ lọc | `thi_truong_the_gioi` mục `my/mau_hinh` |

## Danh mục giả lập Mỹ (`us-paper.html`)

| Chức năng web | Công cụ |
|---|---|
| Danh mục của tôi | `danh_muc_gia_lap` |
| Tạo danh mục giả lập | Không có: nút tạo, Jarvis chỉ đọc |
| Giải đấu | Không có: không làm theo ý chủ web |
| Bảng xếp hạng | Không có: thuộc Giải đấu |

## Phòng phân tích Forex & Vàng (`fx-lab.html`)

| Chức năng web | Công cụ |
|---|---|
| Mọi công cụ xem một mã | `phan_tich_ma` |
| Mọi công cụ xem nhiều mã | `phan_tich_nhieu_ma` |
| Máy tính | `tinh_toan` |

## Phòng phân tích Crypto (`cr-lab.html`)

| Chức năng web | Công cụ |
|---|---|
| Mọi công cụ xem một mã | `phan_tich_ma` |
| Mọi công cụ xem nhiều mã | `phan_tich_nhieu_ma` |
| Máy tính | `tinh_toan` |

## Phòng phân tích Thị Trường Mỹ (`us-lab.html`)

| Chức năng web | Công cụ |
|---|---|
| Mọi công cụ xem một mã | `phan_tich_ma` |
| Mọi công cụ xem nhiều mã | `phan_tich_nhieu_ma` |
| Máy tính | `tinh_toan` |

## Trang không làm

- Luyện đọc đồ thị: không làm theo ý chủ web
- Khấn mã, tử vi: không làm theo ý chủ web
- Trò chơi, Đế Chế Việt: không làm theo ý chủ web
- Quản trị tài khoản: không phải số liệu
