# ETERNAL RIFT – Prompt riêng cho từng nhóm Mini Game

Tài liệu này gồm prompt độc lập để giao cho AI Game Developer. Nên cung cấp Master Prompt/GDD tổng thể của ETERNAL RIFT trước, sau đó gửi từng prompt nhóm riêng biệt.

## Quy chuẩn chung

- Game: ETERNAL RIFT – Solo Action RPG / Roguelite / Dungeon Crawler.
- Engine: Other / Engine Agnostic; phải khảo sát dự án trước, không tự giả định engine.
- Camera: Isometric.
- Art: Stylized Cute Chibi Fantasy.
- Nhân vật: 2D Sprite 8 hướng.
- NPC, quái, thú cưng, vũ khí, trang bị: 2D Sprite, tuyệt đối không dùng model 3D.
- Map: 2.5D nhiều lớp, có chiều sâu, parallax và occlusion khi phù hợp.
- Hub: Rift Haven.
- Solo game: không xây backend multiplayer hoặc leaderboard online.
- Không chỉ tạo UI minh họa: mỗi mini game phải có gameplay thực sự, điều kiện kết thúc, điểm số, phần thưởng và lưu tiến trình.

---

# GROUP A – RESOURCE GATHERING

**Gồm:** Fishing Challenge, Mining Challenge, Treasure Dig, Woodcutting.

## Prompt

Bạn là Senior Game Designer và Gameplay Programmer. Hãy thiết kế và triển khai nhóm mini game Resource Gathering cho ETERNAL RIFT. Mục tiêu là tạo các hoạt động thu thập tài nguyên thư giãn nhưng có kỹ năng, độ khó và khả năng chơi lại. Tài nguyên phải có công dụng cụ thể trong crafting và nâng cấp trang bị.

### 1. Fishing Challenge – Câu cá

Thiết kế gameplay:
1. Người chơi đến hồ câu và chọn điểm câu.
2. Chọn cần câu/mồi nếu đã mở khóa.
3. Ném cần câu và chờ cá cắn.
4. Khi có tín hiệu, người chơi căn thời điểm và giữ chỉ báo trong vùng an toàn.
5. Cá vùng vẫy, đổi hướng hoặc tạo pha giật bất ngờ.
6. Hoàn thành thanh tiến độ để bắt cá; thất bại nếu cá thoát.

Tính năng:
- Nhiều điểm câu có loot table khác nhau.
- Cần câu và mồi có chỉ số/hiệu ứng cân bằng.
- Độ hiếm cá: Common, Uncommon, Rare, Epic, Legendary.
- Cá có kích thước, giá trị, biến thể và hành vi riêng.
- Fish Encyclopedia, Perfect Catch, combo và thành tích.
- Sự kiện cá hiếm theo lịch hoặc điều kiện trong game.

Thiết kế tối thiểu 10 loài cá ban đầu, mỗi loài có ID, độ hiếm, mô tả sprite, hành vi câu, giá trị và phần thưởng. Loot gợi ý: Gold, Fish Scale, Magic Crystal, crafting material và vật phẩm sưu tập. Không để câu cá trở thành nguồn quá dễ của vật liệu nâng cấp hiếm.

### 2. Mining Challenge – Khai thác quặng

Gameplay:
1. Chọn mạch quặng.
2. Quan sát nhịp hoặc điểm yếu.
3. Đập cuốc đúng thời điểm để đạt Good/Perfect Hit.
4. Làm giảm độ bền qua nhiều lượt.
5. Hoàn thành khai thác và nhận vật liệu dựa trên loại mạch, công cụ và kỹ năng.

Tính năng:
- Nhiều loại quặng và mạch quặng.
- Pickaxe có chỉ số/kỹ năng hỗ trợ.
- Weak Point, Critical Mining, Combo.
- Mạch quặng nhiều lớp và mạch hiếm.
- Mining Level, thành tích và sự kiện khai khoáng.

Thiết kế ít nhất 8 loại tài nguyên, ví dụ Iron Ore, Silver Ore, Gold Ore, Magic Crystal, Diamond Fragment. Mỗi loại phải có công dụng cụ thể. Công cụ tốt hơn không được tự động bảo đảm vật liệu hiếm.

### 3. Treasure Dig – Đào kho báu

Gameplay:
- Bản đồ dạng lưới, ví dụ 5×5.
- Người chơi có số lượt đào giới hạn.
- Công cụ dò cung cấp tín hiệu khoảng cách.
- Ô có thể chứa tài nguyên, rương, cổ vật, bẫy hoặc trống.
- Người chơi cân nhắc lựa chọn ô để tối ưu lượt.
- Kết thúc khi tìm được mục tiêu, hết lượt hoặc chủ động dừng.

Tính năng:
- Treasure Map nhiều độ khó.
- Detector/hint có giới hạn.
- Rương thường, rương hiếm, kho báu bí mật.
- Bẫy có cảnh báo và cách xử lý rõ.
- Bộ sưu tập cổ vật.
- Bản đồ đặc biệt mở khóa theo tiến trình dungeon.

Phần thưởng: Gold, Rune Fragment, Enhancement Stone, Crafting Materials, cosmetic và cổ vật. Cổ vật phải có công dụng hoặc giá trị trưng bày. Không để kết quả hoàn toàn ngẫu nhiên; cần manh mối và quyết định chiến thuật.

### 4. Woodcutting – Chặt cây

Gameplay:
- Chọn cây có thể khai thác.
- Thực hiện chuỗi thao tác theo nhịp.
- Căn thời điểm để đạt Perfect Chop.
- Né cành cây/vật cản hoặc sự kiện môi trường.
- Duy trì combo để tăng hiệu suất.
- Hoàn thành số lượt chặt để nhận gỗ.

Tính năng:
- Nhiều loại cây với độ bền/nhịp khác nhau.
- Rìu có chỉ số hoặc hiệu ứng hỗ trợ.
- Combo, Perfect Chop, Critical Harvest.
- Cây cổ đại, cây sự kiện và khu vực mở khóa.

Phần thưởng: Wood, Ancient Wood, Magical Bark, Nature Essence và crafting materials. Mỗi loại phải được dùng trong công thức cụ thể như cung, gậy phép, phụ kiện hoặc nâng cấp.

### Yêu cầu đầu ra Group A

Với từng mini game, cung cấp: overview; gameplay loop; điều khiển; luật và điều kiện thành công/thất bại; score/combo; rank Bronze/Silver/Gold/Diamond; độ khó; reward table; tài nguyên tiêu hao/nhận được; UI wireframe; map/NPC/điểm tương tác; sprite/animation/VFX/SFX; data schema; save/load; edge cases và test cases.

Dùng chung Resource Manager, Inventory, Reward Manager, Score/Rank System và Save Manager. Không tạo tiền tệ hoặc túi đồ riêng. Các thông số phải cấu hình được.

Triển khai prototype theo thứ tự Fishing → Mining → Treasure Dig → Woodcutting. Sau mỗi prototype, kiểm thử, báo cáo file tạo/sửa, lỗi còn lại và chờ xác nhận.

**Definition of Done:** Người chơi vào được hoạt động, chơi trọn một lượt, nhận thưởng đúng một lần, quay về Hub và giữ được tiến trình sau khi tải lại.

---

# GROUP B – SKILL CHALLENGES

**Gồm:** Archery Range, Sword Training, Slime Smash, Dodge Arena.

## Prompt

Bạn là Senior Combat Designer và Gameplay Programmer. Hãy thiết kế và triển khai nhóm Skill Challenges cho ETERNAL RIFT. Nhóm này tập trung vào phản xạ, độ chính xác, đọc tín hiệu và kỹ năng điều khiển. Mini game phải dễ hiểu nhanh nhưng có chiều sâu để cải thiện thành tích.

### 1. Archery Range – Bắn cung

- Người chơi dùng cung đang trang bị hoặc cung luyện tập theo quy tắc cân bằng.
- Có thao tác ngắm, căn lực và bắn.
- Mục tiêu đứng yên, di chuyển ngang/dọc, xuất hiện ngắn hoặc có giáp.
- Có bullseye/critical zone và mục tiêu thưởng.
- Giới hạn thời gian hoặc số mũi tên.
- Điểm dựa trên độ chính xác, thời gian, combo và loại mục tiêu.

Tính năng: Moving Targets, Critical Targets, Combo Shot, Perfect Accuracy, Time Attack, Precision Trial, pattern mục tiêu và Weapon Mastery.

Phần thưởng: Weapon Mastery EXP, Combat Token và vật liệu vũ khí ở mức cân bằng.

### 2. Sword Training – Luyện kiếm

- Đối đầu Training Dummy hoặc NPC huấn luyện.
- Đối thủ phát tín hiệu trước đòn đánh.
- Người chơi tấn công, né, parry và phản công.
- Có combo và cửa sổ Perfect Parry.
- Bài tập có mục tiêu rõ: gây sát thương, sống sót, parry đủ lần hoặc hoàn thành combo.
- Tăng độ khó bằng tốc độ và biến thể đòn, không chỉ tăng máu.

Tính năng: Attack Timing, Dodge, Parry, Counter Attack, Combo Score, Training Lessons, Weapon Mastery và Difficulty Levels. Tách logic huấn luyện khỏi combat dungeon để không vô tình thay đổi trạng thái chiến đấu chính.

### 3. Slime Smash – Đập Slime

- Slime xuất hiện tại các vị trí khác nhau.
- Người chơi click hoặc dùng phím tương tác để đánh.
- Slime thường cho điểm; slime vàng cho điểm thưởng; slime đỏ/giả trừ điểm nếu đánh nhầm.
- Slime đặc biệt cần nhiều hit hoặc cách xử lý riêng.
- Tốc độ xuất hiện tăng dần.

Tính năng: Slime Variants, Combo, Score Multiplier, Time Attack, Special Slime, Boss Slime Round, hit/miss/streak feedback.

Phần thưởng: Slime Essence, Gold, Upgrade Dust và lượng nhỏ monster material.

### 4. Dodge Arena – Né tránh

- Người chơi di chuyển trong arena giới hạn.
- Projectile và hazard xuất hiện theo pattern.
- Vùng nguy hiểm phải có telegraph rõ trước khi kích hoạt.
- Có safe zone, vật cản di chuyển và đợt tấn công phối hợp.
- Mục tiêu là sống sót hoặc hoàn thành số wave.
- Perfect Dodge có thể cộng điểm/bonus ngắn nhưng không tạo bất tử kéo dài.

Tính năng: Projectile Patterns, Telegraph/Safe Zones, Moving Hazards, Survival Time, Difficulty Scaling, Perfect Dodge và arena modifiers.

Phần thưởng: Defense Crystal, Dodge Token, Movement Stone.

### Yêu cầu đầu ra Group B

Mô tả và triển khai: gameplay loop; control scheme; hitbox/hurtbox/timing window; score/combo/multiplier/rank; difficulty scaling; cách sinh mục tiêu/đòn đánh; telegraph công bằng; UI/camera/feedback; sprite animation/VFX/SFX; reward table; data/config; save record; test input, collision, pause, restart và kết quả.

Tái sử dụng input, animation và combat data nếu phù hợp nhưng không làm thay đổi combat dungeon. Tất cả nhân vật/mục tiêu/quái vẫn là 2D Sprite.

Prototype theo thứ tự Slime Smash → Archery Range → Sword Training → Dodge Arena.

**Definition of Done:** Điều khiển phản hồi chính xác, điểm số nhất quán, phần thưởng không bị nhân đôi khi restart hoặc thoát giữa chừng.

---

# GROUP C – CRAFTING & PUZZLE

**Gồm:** Blacksmith Rhythm, Alchemy Puzzle, Rune Puzzle.

## Prompt

Bạn là Senior Systems Designer và Gameplay Programmer chuyên về crafting, item progression và puzzle mechanics. Hãy thiết kế và triển khai nhóm Crafting & Puzzle cho ETERNAL RIFT. Đây là nhóm liên kết trực tiếp với Equipment, Inventory, Crafting và Enhancement.

### 1. Blacksmith Rhythm – Rèn theo nhịp

Gameplay:
1. Chọn công thức hoặc trang bị cần rèn.
2. Kiểm tra nguyên liệu và chi phí.
3. NPC thợ rèn bắt đầu quy trình.
4. Người chơi đập búa theo nhịp.
5. Mỗi thao tác có kết quả Miss, Good, Great hoặc Perfect.
6. Tổng kết chất lượng và trả kết quả.

Tính năng: Timing Bar/shrinking ring, nhiều pattern, Perfect Forge, chất lượng quy trình, hammer cosmetic/bonus hợp lý, công thức theo cấp độ và Forging Mastery.

Quy tắc bắt buộc:
- Hiển thị nguyên liệu/chi phí trước khi xác nhận.
- Không tiêu hao vật phẩm khi chỉ xem trước.
- Sau xác nhận, xử lý tiêu hao và kết quả bằng transaction logic an toàn.
- Hiệu suất mini game chỉ tăng bonus trong giới hạn đã thiết kế; không tự ý nâng rarity hoặc bảo đảm cường hóa.
- Không phá hủy trang bị gốc khi chưa có thiết kế rõ ràng và xác nhận người chơi.

Phần thưởng: Enhancement Stone, Refinement Dust, Forging Core, Rare Metal và bonus crafting theo hiệu suất.

### 2. Alchemy Puzzle – Pha chế

Gameplay:
1. Chọn công thức đã biết hoặc thử nghiệm.
2. Chọn nguyên liệu từ inventory.
3. Đưa nguyên liệu theo đúng thứ tự.
4. Điều chỉnh nhiệt độ/thời gian.
5. Khuấy hoặc thao tác theo tín hiệu.
6. Nhận kết quả theo độ chính xác.

Tính năng: Recipe Book, Ingredient Collection, Mixing Order, Temperature Control, Timing Interaction, Potion Quality, Recipe Discovery và Alchemy Mastery.

Các mức chất lượng có thể là Failed, Basic, Good, Excellent; phải giải thích ảnh hưởng từng mức.

Sản phẩm: HP Potion, Attack Potion, Defense Potion, Elemental Essence, Catalyst và alchemy materials. Cảnh báo rõ khi thử nghiệm có thể tiêu hao nguyên liệu.

### 3. Rune Puzzle – Cổ ngữ

- Bảng rune gồm ô có thể xoay hoặc di chuyển.
- Người chơi kết nối ký hiệu theo mục tiêu.
- Có giới hạn lượt hoặc thời gian theo chế độ.
- Chuỗi kết nối đúng kích hoạt chain reaction.
- Độ khó tăng dần và luật phải được giải thích trước.

Tính năng: Rune Board, Rotation/Movement, Rune Matching, Chain Reaction, Limited Moves, Difficulty, Daily Puzzle và Rune Discovery.

Phần thưởng: Rune Fragment, Enchantment Stone và vật liệu nâng cấp rune/kỹ năng.

Mỗi puzzle phải có nghiệm hợp lệ. Nếu sinh ngẫu nhiên, phải kiểm tra solvability trước khi hiển thị.

### Yêu cầu đầu ra Group C

Cung cấp luật chơi và ví dụ một lượt; luồng chọn công thức/nguyên liệu và xác nhận tiêu hao; điều khiển; score/quality; output table; UI wireframe; animation/VFX/SFX; data schema; tích hợp Inventory/Equipment/Crafting/Enhancement; test thiếu nguyên liệu, thoát game, lưu lỗi và nhận thưởng lặp.

Blacksmith dùng chung quy tắc chi phí và enhancement RPG; Alchemy dùng chung inventory/recipe data; Rune Puzzle dùng chung rune item definition. Tách score mini game khỏi logic quyết định giá trị item cuối cùng.

Triển khai Blacksmith Rhythm → Alchemy Puzzle → Rune Puzzle.

**Definition of Done:** Kết quả phản ánh hiệu suất, nguyên liệu xử lý chính xác và dữ liệu đúng sau khi tải lại.

---

# GROUP D – PET & SPECIAL ACTIVITIES

**Gồm:** Pet Race và các hệ thống sưu tập/phát triển thú cưng.

## Prompt

Bạn là Senior Game Designer và Gameplay Programmer chuyên về pet progression và casual racing. Hãy thiết kế và triển khai Pet Activities cho ETERNAL RIFT. Thú cưng là nội dung bổ trợ, không phải điều kiện bắt buộc để vượt dungeon.

### 1. Pet Race – Đua thú cưng

Gameplay:
1. Chọn pet đã sở hữu.
2. Chọn đường đua và độ khó.
3. Xem trước địa hình, chướng ngại và điều kiện.
4. Bắt đầu với đối thủ NPC.
5. Điều khiển pet bằng thao tác đúng thời điểm, đổi lane hoặc dùng kỹ năng hợp lệ.
6. Hoàn thành đường đua và nhận thứ hạng.

Tính năng:
- Pet Selection.
- Pet Stats: Speed, Stamina, Handling, Skill.
- Race Tracks, Obstacles, Boost, Pet Skills.
- NPC Racers, Race Ranking, Best Personal Record.
- Nhiều độ khó và điều kiện đường đua.

Thiết kế tối thiểu 6 pet ban đầu. Mỗi pet cần ID, tên, silhouette/ngoại hình 2D, animation chạy/idle/thắng/thua/phản ứng, chỉ số, kỹ năng hoặc đặc tính cân bằng và nguồn mở khóa.

Đường đua phải có bố cục/chướng ngại khác nhau, không chỉ đổi màu nền. Va chạm và điều khiển phải công bằng, có thể đọc trước.

### 2. Pet Collection & Progression

Thiết kế:
- Pet Collection.
- Pet Level và EXP.
- Pet Food.
- Pet Bond/Affinity nếu phù hợp.
- Pet Evolution.
- Pet Cosmetic.
- Pet Profile và Encyclopedia.

Nguyên tắc:
- Pet progression không tạo khoảng cách sức mạnh quá lớn.
- Không bắt buộc nâng cấp pet để hoàn thành dungeon.
- Cosmetic không thay đổi hitbox/gameplay.
- Mọi tài nguyên pet có nguồn kiếm và công dụng rõ.

Phần thưởng: Pet EXP, Pet Food, Evolution Materials, Cosmetic, Race Token và Gold ở mức cân bằng. Có First Completion, Repeat Reward, Daily Challenge và Achievement. Chỉ lưu kỷ lục cá nhân/local; không xây leaderboard online.

### Yêu cầu đầu ra Group D

Cung cấp gameplay loop; control scheme; luật đua/điều kiện kết thúc; pet stats và tác động; track/obstacle patterns; ranking/reward table; UI chọn pet, chọn đường đua, gameplay và kết quả; sprite/animation requirements; data schema; save/load; test collision, reset, pause, pet không hợp lệ và claim reward.

Bắt đầu bằng một đường đua prototype và 2 pet mẫu. Kiểm chứng điều khiển, va chạm và vòng lặp cuộc đua rồi mới mở rộng lên 6 pet và nhiều đường đua. Tất cả pet là 2D Sprite Cute Chibi Fantasy, không dùng model 3D.

**Definition of Done:** Người chơi chọn pet, đua, hoàn thành, nhận thưởng, lưu kỷ lục và thấy tiến trình pet được cập nhật.

---

# PROMPT BỔ SUNG – ADVENTURE BOARD

Hãy thiết kế và triển khai Adventure Board tại Central Plaza của Rift Haven.

Loại nhiệm vụ:
- Daily Quest.
- Weekly Quest.
- Mini Game Challenge.
- Dungeon Challenge.
- Collection Challenge.
- Milestone.

Ví dụ: câu 5 cá; khai thác 10 quặng; đạt mốc điểm Archery; hoàn thành Blacksmith Rhythm; tiêu diệt quái trong dungeon; hoàn thành dungeon; chơi nhiều mini game khác nhau.

Yêu cầu:
1. Mỗi quest có ID, loại, điều kiện, tiến độ, thời hạn và reward.
2. Tiến độ cập nhật từ event gameplay thực tế, không phải UI giả.
3. Có trạng thái locked, active, completed, claimed, expired khi phù hợp.
4. Có Adventure EXP và Reward Track.
5. Có reroll nếu được thiết kế, với giới hạn/chi phí rõ.
6. Lưu trạng thái và không trao thưởng trùng.
7. Khuyến khích trải nghiệm đa dạng, không ép farm một hoạt động duy nhất.

Thiết kế UI, data model, event integration và test cases.

---

# PROMPT BỔ SUNG – RIFT EXPEDITION

Hãy thiết kế Rift Expedition: người chơi gửi chuyến thám hiểm đến khu vực đã mở khóa và nhận tài nguyên sau một khoảng thời gian.

Khu vực mẫu:
- Enchanted Forest.
- Forgotten Ruins.
- Volcanic Abyss.
- Frozen Kingdom.
- Cursed Graveyard.

Mỗi khu vực có Unlock Requirement, Duration, Loot Table, Reward Range, Event Pool, Risk Level và giới hạn chuyến đi nếu cần.

Gameplay:
1. Chọn khu vực.
2. Xem thời gian và phần thưởng dự kiến.
3. Chọn pet/hỗ trợ nếu đã mở khóa.
4. Xác nhận bắt đầu.
5. Lưu timestamp và cấu hình chuyến đi.
6. Khi đủ thời gian, quay lại nhận báo cáo và phần thưởng.

Yêu cầu kỹ thuật:
- Solo game, không cần backend multiplayer.
- Tính tiến trình bằng timestamp trong save data.
- Xử lý thoát game, tải lại, đổi giờ hệ thống và dữ liệu không hợp lệ.
- Không cho claim nhiều lần.
- Expedition chỉ bổ trợ, không thay thế dungeon/mini game.
- Nếu có thể, dùng thời gian đáng tin cậy hoặc biện pháp phát hiện chỉnh giờ để hạn chế exploit.

Thiết kế UI, data schema, reward logic, save/load và test cases.

---

# CHECKLIST NGHIỆM THU CHUNG

- [ ] Vào mini game được từ Adventure Hub.
- [ ] Có hướng dẫn điều khiển và luật chơi.
- [ ] Gameplay hoạt động thật, không phải mock UI.
- [ ] Input chính xác và có feedback.
- [ ] Có trạng thái bắt đầu, đang chơi, kết thúc và nhận thưởng.
- [ ] Pause/restart/thoát đúng quy tắc.
- [ ] Score và rank tính đúng.
- [ ] Reward chỉ được cấp một lần.
- [ ] Inventory và Resource Manager cập nhật chính xác.
- [ ] Save/load giữ tiến trình.
- [ ] Không có lỗi chặn gameplay.
- [ ] Asset đúng chuẩn 2D/2.5D.
- [ ] Có test cases và kết quả kiểm thử.
- [ ] Có báo cáo file tạo/sửa và vấn đề còn tồn tại.

## Quy tắc làm việc cuối cùng

Không triển khai tất cả nhóm cùng lúc.

Với từng nhóm:
1. Đọc Master Prompt và GDD hiện có.
2. Khảo sát codebase, xác định engine/framework thực tế.
3. Trình bày thiết kế và dependencies.
4. Chờ xác nhận trước thay đổi lớn.
5. Xây dựng prototype chơi được.
6. Kiểm thử và báo cáo.
7. Chỉ mở rộng sau khi prototype đạt yêu cầu.

Không tự ý thay đổi combat, inventory, equipment, economy hoặc save architecture hiện có nếu chưa phân tích tác động và đề xuất phương án tương thích.
