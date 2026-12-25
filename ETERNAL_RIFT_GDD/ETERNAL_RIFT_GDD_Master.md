# ETERNAL RIFT

## Game Design Foundation & Art Direction --- Master Document

**Phiên bản:** 1.1\
**Ngày cập nhật:** 26/12/2026\
**Trạng thái:** Phase 1 -- Game Foundation đã được định hướng; cấu hình
hiển thị nhân vật và môi trường đã được người dùng chốt.

> **Tóm tắt:** ETERNAL RIFT là game Action RPG / Roguelite vượt dungeon
> theo 15 wave. Sau mỗi wave, người chơi chọn một nâng cấp. Người chơi
> sử dụng vũ khí cận chiến hoặc tầm xa, thu thập trang bị, nâng cấp
> trang bị và chơi lại dungeon để farm phần thưởng. Game có phong cách
> Cute Chibi Fantasy -- Storybook RPG. Nhân vật, vũ khí, trang bị và
> quái vật sử dụng đồ họa 2D/2.5D, không dùng model 3D. Góc nhìn
> Isometric, nhân vật hiển thị bằng sprite 8 hướng và map là môi trường
> 2.5D có chiều sâu, nhiều lớp.

------------------------------------------------------------------------

# 1. Cấu hình dự án đã chốt

  -----------------------------------------------------------------------
  Hạng mục                            Cấu hình
  ----------------------------------- -----------------------------------
  Tên dự án                           ETERNAL RIFT

  Thể loại                            Action RPG, Roguelite, Dungeon
                                      Crawler, Loot-based RPG

  Engine                              Other / chưa khóa engine

  Multiplayer                         Solo / Single-player trong phiên
                                      bản đầu

  Art style                           Stylized -- Cute Chibi Fantasy

  Camera                              Isometric

  Character rendering                 2D Sprite 8 hướng

  Character equipment                 Layered 2D sprites

  Weapon rendering                    2D sprites

  Monster / Boss rendering            2D sprites và sprite animation

  Map rendering                       Map 2.5D có chiều sâu, vật thể
                                      nhiều lớp

  Dungeon structure                   15 wave mỗi lượt

  Run upgrade                         Chọn 1 nâng cấp sau mỗi wave hoàn
                                      thành

  Permanent progression               Nhân vật, trang bị, bộ sưu tập,
                                      mastery, crafting

  Future expansion                    Có thể nghiên cứu Co-op / MMO sau
                                      MVP; chưa triển khai trong bản đầu
  -----------------------------------------------------------------------

## 1.1. Cấu hình đồ họa đã xác nhận

-   **Nhân vật:** 2D Sprite 8 hướng. Nhân vật thay đổi hình ảnh theo
    hướng di chuyển để tạo cảm giác Isometric tự nhiên.
-   **Môi trường:** Map 2.5D có chiều sâu, vật thể nhiều lớp.
-   **Nhân vật, trang bị, vũ khí, quái vật:** Không dựng model 3D.
-   **Engine:** Vẫn để mở. Có thể dùng engine hỗ trợ sprite, layer,
    depth sorting và camera Isometric.

![Cấu hình đồ họa đã
chốt](references/02_confirmed_graphics_configuration.webp)

## 1.2. Hiểu đúng về 2D / 2.5D

"2.5D" mô tả cách tổ chức không gian, camera và chiều sâu của gameplay;
không có nghĩa các nhân vật phải là model 3D.

-   Nhân vật và quái tồn tại dưới dạng sprite 2D.
-   Trang bị và vũ khí là sprite độc lập hoặc layer sprite.
-   Map sử dụng nhiều lớp hình ảnh, tile hoặc asset 2.5D.
-   Hệ thống render xử lý thứ tự trước/sau, che khuất và chiều sâu.
-   Bóng đổ, parallax và VFX giúp tăng cảm giác không gian.

------------------------------------------------------------------------

# 2. Art Direction -- Cute Chibi Fantasy

## 2.1. Hình tham khảo gốc

Hình dưới đây là nguồn tham chiếu chính cho phong cách nhân vật và trang
bị. Cần giữ lại các đặc điểm: nhân vật chibi đầu lớn, mắt biểu cảm, cơ
thể nhỏ gọn, trang phục Fantasy dễ thương, màu pastel ấm, đường viền vẽ
tay và phụ kiện/vũ khí có silhouette rõ ràng.

![Hình tham khảo phong cách nhân vật và trang
bị](references/01_character_equipment_style_reference.webp)

## 2.2. Tên phong cách

**Cute Chibi Fantasy -- Storybook RPG**

Đây là phong cách hình ảnh chính thức của ETERNAL RIFT. Không tự ý
chuyển sang realistic fantasy, dark realistic, anime realistic hoặc nhân
vật MMORPG tỷ lệ người thật.

## 2.3. Quy chuẩn tạo hình

  Thành phần           Quy chuẩn
  -------------------- ------------------------------------------------
  Tỷ lệ cơ thể         Khoảng 2.5--3 đầu
  Đầu                  To, tròn, dễ nhận diện
  Mắt                  To, long lanh, có highlight
  Mũi / miệng          Nhỏ, đơn giản, biểu cảm
  Tay chân             Ngắn, gọn, hơi mũm mĩm
  Bàn tay / bàn chân   Bo tròn, dễ thương
  Trang phục           Fantasy Adventure, có chi tiết nhưng không rối
  Màu sắc              Pastel, tươi sáng, phối màu hài hòa
  Đường nét            Viền đậm, sạch, bo tròn
  Tổng thể             Cute, charming, collectible

## 2.4. Quy tắc nhất quán hình ảnh

-   Mọi nhân vật, quái vật, Boss, vũ khí và trang bị phải thuộc cùng một
    thế giới hình ảnh.
-   Quái vật có thể đáng sợ hoặc nguy hiểm, nhưng vẫn phải có ngôn ngữ
    tạo hình stylized/chibi.
-   Không trộn sprite chibi với model 3D photorealistic.
-   Vũ khí có thể oversized hơn tỷ lệ thực để dễ đọc ở camera Isometric.
-   Chi tiết phải đủ rõ ở kích thước gameplay; tránh quá nhiều đường nét
    nhỏ.
-   Rarity cần khác biệt về silhouette, ornament, vật liệu và VFX, không
    chỉ đổi màu.

------------------------------------------------------------------------

# 3. Character System -- Hệ thống nhân vật

## 3.1. Nhân vật khởi đầu

MVP có hai mẫu nhân vật: - Male Adventurer. - Female Adventurer.

Hai nhân vật dùng chung gameplay logic, combat logic, equipment rules và
animation interface. Khác biệt nằm ở sprite, proportions, tóc, gương
mặt, trang phục và một số biến thể animation phù hợp.

## 3.2. Hệ thống sprite 8 hướng

Nhân vật phải có thể hiển thị theo 8 hướng:

1.  North.
2.  North-East.
3.  East.
4.  South-East.
5.  South.
6.  South-West.
7.  West.
8.  North-West.

Ưu tiên vẽ đủ 8 hướng cho các animation quan trọng. Nếu cần giảm khối
lượng sản xuất ở MVP, có thể dùng 4 hướng và flip cho các hướng đối xứng
phù hợp; không flip các chi tiết bất đối xứng như vũ khí, khiên, biểu
tượng hoặc phụ kiện lệch bên.

## 3.3. Animation bắt buộc

  Animation     Mô tả
  ------------- ---------------------------------------
  Idle          Đứng chờ, có chuyển động nhẹ
  Walk          Đi bộ
  Run           Chạy
  Attack 1--3   Combo đánh thường
  Skill 1--3    Kỹ năng
  Ultimate      Tuyệt kỹ
  Dodge         Né tránh
  Hit           Nhận sát thương
  Death         Chết
  Victory       Chiến thắng
  Emote         Biểu cảm / tương tác xã hội tương lai

Animation nên có anticipation và follow-through hơi phóng đại để tạo cảm
giác hoạt hình đáng yêu, nhưng vẫn phải rõ ràng và phản hồi tốt trong
combat.

## 3.4. Character customization

Các thành phần có thể tùy chỉnh: - Kiểu tóc và màu tóc. - Mắt và biểu
cảm. - Màu da. - Mũ. - Áo / giáp thân. - Quần. - Găng tay. - Giày. - Áo
choàng. - Phụ kiện. - Vũ khí và khiên.

Không cần tạo lại toàn bộ nhân vật khi thay một món trang bị. Hệ thống
phải hỗ trợ thay thế từng layer độc lập.

## 3.5. Cấu trúc layer gợi ý

``` text
Character
├── Shadow
├── Body
├── Face
├── Eyes
├── Hair_Back
├── Pants
├── Boots
├── Armor
├── Gloves
├── Hair_Front
├── Head_Equipment
├── Cape
├── Main_Weapon
├── Offhand
└── VFX
```

Thứ tự layer có thể thay đổi theo hướng nhìn và animation. Ví dụ, vũ khí
hoặc tay có thể nằm phía sau thân ở một số hướng và nằm phía trước ở
hướng khác.

------------------------------------------------------------------------

# 4. Equipment System -- Hệ thống trang bị

## 4.1. Slot trang bị

Đề xuất mở rộng thành 7 slot:

  Slot        Nội dung
  ----------- -------------------------------
  Head        Mũ, nón, mũ giáp
  Armor       Áo, giáp thân, áo choàng thân
  Pants       Quần, giáp chân
  Gloves      Găng tay
  Boots       Giày, ủng
  Main Hand   Vũ khí chính
  Off-hand    Khiên hoặc vật phẩm tay phụ

Off-hand phụ thuộc loại vũ khí. Đại kiếm, cung hoặc vũ khí hai tay không
thể trang bị khiên cùng lúc.

Có thể bổ sung Accessories như nhẫn, vòng cổ và bông tai ở giai đoạn mở
rộng.

## 4.2. Mỗi trang bị cần hai loại hình ảnh

**A. Equipment Icon** - Dùng trong Inventory, Equipment UI, Loot,
Reward. - Nền trong suốt hoặc nền UI theo quy chuẩn. - Silhouette rõ khi
hiển thị nhỏ.

**B. Character Equipment Sprite** - Dùng để hiển thị trực tiếp trên nhân
vật. - Có hướng / biến thể tương thích với sprite 8 hướng. - Có anchor
point để gắn đúng vị trí. - Phải tương thích với animation và layer của
nhân vật.

## 4.3. Rarity và Star

Không gộp Rarity và Star thành một hệ thống.

  Thuộc tính    Ý nghĩa
  ------------- -------------------------------------------
  Rarity        Chất lượng, độ hiếm, tiềm năng thuộc tính
  Star          Bậc phát triển của trang bị
  Item Level    Mức sức mạnh cơ bản
  Enhancement   Cấp cường hóa
  Affix         Thuộc tính phụ
  Set Bonus     Hiệu ứng khi mặc đủ bộ

Rarity equipment đề xuất: - Common. - Uncommon. - Rare. - Epic. -
Legendary. - Mythic.

Run Upgrade dùng một hệ thống riêng: Đồng → Bạc → Vàng → Kim cương.

## 4.4. Nâng cấp trang bị

Các hệ thống có thể triển khai theo từng giai đoạn: - Enhancement: tăng
cấp cường hóa. - Fusion: hợp nhất hoặc tiêu hao bản sao/nguyên liệu. -
Reforge: đổi thuộc tính phụ. - Awakening: mở tiềm năng đặc biệt ở giai
đoạn cao. - Set Bonus: hiệu ứng khi trang bị đủ bộ.

Không nhất thiết đưa tất cả vào MVP. MVP nên có loot, inventory,
equip/unequip và enhancement cơ bản trước.

------------------------------------------------------------------------

# 5. Weapon System -- Hệ thống vũ khí

## 5.1. Hai nhóm vũ khí

**Melee** - Sword. - Greatsword. - Dual Daggers. - Spear. - Hammer. -
Axe. - Scythe.

**Ranged** - Bow. - Crossbow. - Magic Staff. - Wand. - Gun hoặc vũ khí
tầm xa Fantasy khác nếu phù hợp thế giới game.

Danh sách trên là định hướng mở rộng, không phải tất cả đều bắt buộc
trong MVP.

## 5.2. Mỗi vũ khí có bộ kỹ năng riêng

Mỗi weapon definition cần: - Basic attack. - Combo sequence. -
Skill 1. - Skill 2. - Ultimate. - Passive effect. - Attack range. -
Attack speed. - Damage type. - Animation references. - VFX references. -
Upgrade pool.

Ví dụ Greatsword: - Đòn 1: chém ngang. - Đòn 2: chém dọc. - Đòn 3: xoay
người gây sát thương diện rộng. - Skill: Charged Slash. - Skill: Ground
Smash. - Skill: Whirlwind. - Ultimate: Inferno Impact.

## 5.3. Vũ khí và sprite

Vũ khí phải có: - Icon. - Sprite cầm trên tay. - Hướng / biến thể theo
hướng nhân vật. - Grip / anchor position. - Sprite hoặc frame cho các
animation tấn công. - VFX tương ứng. - Rarity variants nếu có.

------------------------------------------------------------------------

# 6. Roguelite Upgrade System

## 6.1. Luật nâng cấp

-   Mỗi wave hoàn thành, người chơi chọn 1 trong 3 nâng cấp.
-   Nâng cấp áp dụng ngay cho run hiện tại.
-   Upgrade được lưu trong Run Build.
-   Sau khi kết thúc run, upgrade tạm thời được reset.
-   Các phần thưởng được xác định là permanent mới được giữ lại.

## 6.2. Bốn bậc nâng cấp

  Tier   Tên         Định hướng
  ------ ----------- -------------------------------------------
  1      Đồng        Hiệu ứng cơ bản
  2      Bạc         Hiệu ứng mạnh hơn hoặc thêm điều kiện
  3      Vàng        Hiệu ứng mạnh, có synergy
  4      Kim cương   Hiệu ứng hiếm, có thể thay đổi cách build

Mỗi upgrade cần có ID, tên, mô tả, tier, điều kiện xuất hiện, weapon
compatibility, stacking rules, hiệu ứng gameplay và icon.

## 6.3. Ví dụ nâng cấp

-   Tăng sát thương đòn đánh.
-   Tăng tốc độ đánh.
-   Tăng tỷ lệ chí mạng.
-   Đòn đánh gây cháy.
-   Đòn đánh có cơ hội gây đóng băng.
-   Đạn xuyên thêm mục tiêu.
-   Tăng bán kính kỹ năng.
-   Hồi máu khi tiêu diệt quái.
-   Tạo khiên sau khi né.
-   Tăng sát thương lên Elite và Boss.

## 6.4. Synergy

Thiết kế synergy giữa: - Weapon type. - Element. - Critical. - Attack
speed. - Projectile. - Status effects. - Summon. - Defense / sustain.

Mục tiêu là người chơi có thể tạo nhiều build khác nhau qua từng lượt.

------------------------------------------------------------------------

# 7. Dungeon System -- Cấu trúc 15 wave

## 7.1. Cấu trúc wave đề xuất

    Wave Nội dung
  ------ -----------------------------
       1 Làm quen với quái cơ bản
       2 Tăng mật độ quái
       3 Bổ sung quái có hành vi mới
       4 Xuất hiện Elite
       5 Mini Boss
       6 Quái phối hợp nhiều loại
       7 Environmental Hazard
       8 Quái hỗ trợ / hồi máu
       9 Elite Encounter
      10 Dungeon Guardian
      11 Tăng độ khó và mật độ quái
      12 Special Monster
      13 Environmental Event
      14 Elite Boss Guard
      15 Final Boss

## 7.2. Quy tắc phần thưởng

-   Mỗi wave hoàn thành đều mở màn hình chọn 1 trong 3 upgrade.
-   Boss wave có phần thưởng riêng.
-   Sau wave 15, người chơi nhận Victory Boon hoặc phần thưởng kết thúc
    run; không nên tạo cảm giác cần thêm combat upgrade sau khi Boss đã
    chết.
-   Dungeon đã mở khóa có thể chơi lại để thu thập loot và nguyên liệu.

## 7.3. Thời lượng mục tiêu

Mục tiêu ban đầu khoảng 15--25 phút mỗi lượt. Đây là giả thuyết thiết kế
cần kiểm thử và cân bằng.

------------------------------------------------------------------------

# 8. World & Map Design

## 8.1. Bảy khu vực thế giới

1.  **Enchanted Forest:** Rừng phép thuật, nấm khổng lồ, cây cổ thụ,
    sinh vật ma thuật.
2.  **Forgotten Ruins:** Phế tích cổ đại, bẫy cơ học, tượng đá và
    Guardian.
3.  **Volcanic Abyss:** Dung nham, núi lửa, quái hệ lửa.
4.  **Frozen Kingdom:** Băng tuyết, bão tuyết, quái hệ băng.
5.  **Cursed Graveyard:** Nghĩa địa ma ám, undead và linh hồn.
6.  **Celestial Temple:** Đền trời, ánh sáng và thiên thần sa ngã.
7.  **Abyssal Dimension:** Không gian dị giới, quái vật biến dị và Boss
    cuối.

## 8.2. Dungeon đầu tiên -- Enchanted Forest

Đây là khu vực nên được phát triển đầu tiên để làm vertical slice.

Các thành phần: - Arena chính. - Khu vực spawn quái xung quanh. - Vật
cản tạo chiến thuật. - Cây, đá, nấm, bụi cỏ, hồ nước. - Hazard zones. -
Boss arena. - Lối vào và cổng thoát dungeon. - Layer tiền cảnh có thể
che nhân vật khi đi phía sau.

## 8.3. Map 2.5D nhiều lớp

Cấu trúc gợi ý:

``` text
Map
├── Background
├── Far Environment
├── Ground / Tile Layer
├── Walkable Objects
├── Gameplay Objects
├── Characters and Monsters
├── Foreground Objects
├── VFX Layer
└── UI / World Indicators
```

Không phải mọi map đều cần đúng cấu trúc này; cần điều chỉnh theo engine
và loại màn chơi.

Các yêu cầu quan trọng: - Isometric movement. - Depth sorting. - Y-based
sorting hoặc depth key phù hợp. - Occlusion: vật thể phía trước có thể
che sprite. - Ground shadows. - Layered environment. - Parallax khi phù
hợp. - Collision riêng cho vật thể gameplay. - Tách visual layer và
collision layer.

------------------------------------------------------------------------

# 9. Combat & Controls

## 9.1. Điều khiển PC đề xuất

  Phím          Chức năng
  ------------- -----------------
  W A S D       Di chuyển
  Mouse Left    Đánh thường
  Mouse Right   Kỹ năng chính
  Q             Skill 1
  E             Skill 2
  R             Ultimate
  Space         Dash / Dodge
  1--5          Consumable
  I             Inventory
  C             Character
  Tab           Map / Objective

Có thể điều chỉnh key binding trong giai đoạn UI/UX.

## 9.2. Chỉ số nhân vật

**Offensive** - Attack Damage. - Physical Damage. - Magic Damage. -
Critical Chance. - Critical Damage. - Attack Speed. - Armor Penetration.

**Defensive** - Max HP. - Defense. - Damage Reduction. - Dodge Chance. -
Shield. - Resistance. - Lifesteal.

**Utility** - Movement Speed. - Cooldown Reduction. - Pickup Range. -
EXP Gain. - Healing Bonus.

------------------------------------------------------------------------

# 10. Permanent & Temporary Progression

Tách biệt rõ hai lớp tiến trình.

## 10.1. Temporary Progression -- Trong run

Reset sau khi kết thúc lượt: - Weapon upgrades. - Run buffs. - Elemental
synergies. - Temporary skills. - Run-specific artifacts.

## 10.2. Permanent Progression -- Ngoài run

Được lưu lâu dài: - Character level. - Equipment collection. - Weapon
collection. - Weapon mastery. - Crafting. - Achievements. - Dungeon
unlocks. - Pet collection ở giai đoạn mở rộng.

Trang bị mang vào dungeon ảnh hưởng sức mạnh ban đầu. Upgrade trong 15
wave chỉ tồn tại trong run, trừ phần thưởng được định nghĩa rõ là
permanent.

------------------------------------------------------------------------

# 11. Enemy & Boss Design

## 11.1. Quy chuẩn đồ họa

Quái và Boss dùng sprite 2D, đồng bộ với Cute Chibi Fantasy.

Mỗi quái thường cần: - Idle. - Walk. - Attack. - Skill (nếu có). -
Hit. - Death.

Boss cần thêm: - Intro. - Phase transition. - Ultimate. - Enrage. -
Defeat.

## 11.2. Thiết kế gameplay

Mỗi enemy definition nên xác định: - Vai trò: melee, ranged, tank,
support, summoner, assassin... - HP, damage, defense, movement speed. -
Aggro range. - Attack range. - Attack patterns. - Telegraph / cảnh báo
đòn đánh. - Drop table. - Wave eligibility. - Elite modifier
compatibility.

Boss phải có pattern dễ đọc, telegraph rõ ràng và các phase có thay đổi
hành vi thực sự.

------------------------------------------------------------------------

# 12. Technical Architecture -- Engine Agnostic

Engine chưa được khóa. Thiết kế logic độc lập engine trước, sau đó chọn
cách triển khai phù hợp.

## 12.1. Các lớp kiến trúc

1.  **Presentation Layer:** Sprite rendering, animation, VFX, audio, UI,
    camera.
2.  **Gameplay Layer:** Combat, wave, enemy AI, skills, upgrades, loot.
3.  **Domain Layer:** Character, weapon, equipment, inventory,
    progression.
4.  **Data & Infrastructure:** Config, save data, random generator,
    asset registry.

Gameplay logic không phụ thuộc trực tiếp vào sprite hoặc animation. Ví
dụ, vũ khí được định nghĩa bằng data và behavior; sprite/animation chỉ
là phần hiển thị.

## 12.2. Module gợi ý

``` text
EternalRift/
├── Core/
│   ├── GameManager
│   ├── EventBus
│   ├── StateMachine
│   └── SaveManager
├── Character/
│   ├── CharacterController
│   ├── CharacterStats
│   ├── CharacterCustomization
│   └── CharacterEquipment
├── Combat/
│   ├── CombatManager
│   ├── DamageSystem
│   ├── HitDetection
│   ├── SkillSystem
│   └── StatusEffectSystem
├── Weapons/
│   ├── WeaponManager
│   ├── WeaponDefinitions
│   ├── WeaponSkills
│   └── WeaponUpgradeSystem
├── Dungeon/
│   ├── DungeonManager
│   ├── WaveManager
│   ├── SpawnManager
│   └── BossManager
├── Enemies/
│   ├── EnemyController
│   ├── EnemyAI
│   └── EnemyDefinitions
├── Progression/
│   ├── UpgradeManager
│   ├── EquipmentManager
│   ├── InventoryManager
│   └── LootManager
├── Data/
│   ├── Characters
│   ├── Weapons
│   ├── Equipment
│   ├── Monsters
│   ├── Dungeons
│   └── Upgrades
└── Presentation/
    ├── Camera
    ├── SpriteAnimation
    ├── VFX
    ├── Audio
    └── UI
```

Đây là cấu trúc module logic tham khảo, không phải cấu trúc folder bắt
buộc của engine cụ thể.

## 12.3. Sprite pipeline

Mỗi sprite asset cần metadata: - Unique ID. - File path. - Sprite
dimensions. - Frame count. - Frame duration. - Pivot point. - Anchor
points. - Direction mapping. - Animation name. - Layer order. -
Transparency requirements. - Atlas / packing group.

Quy tắc đặt tên gợi ý:

``` text
character_male_idle_south_001
character_male_walk_south_001
weapon_iron_sword_icon
weapon_iron_sword_sprite_south
monster_forest_slime_attack_east_001
equipment_forest_armor_sprite_north
```

## 12.4. Performance

-   Dùng sprite atlas khi phù hợp.
-   Tránh tạo quá nhiều draw calls không cần thiết.
-   Cân nhắc object pooling cho projectile, damage numbers và VFX.
-   Giới hạn số animation/VFX nặng đồng thời.
-   Tối ưu texture resolution theo kích thước hiển thị thực tế.
-   Tách collision và visual representation.
-   Thiết kế asset pipeline có thể mở rộng.

------------------------------------------------------------------------

# 13. MVP -- Phạm vi phiên bản đầu

## 13.1. Nội dung mục tiêu

  Hạng mục             Số lượng / phạm vi
  ------------------ --------------------
  Dungeon                               1
  Wave                                 15
  Nhân vật                 2 mẫu (nam/nữ)
  Vũ khí                                4
  Quái thường                           6
  Elite                                 2
  Boss / Mini Boss                      3
  Run upgrades                        20+
  Equipment slots                       7
  Main Hub                 1 hub tối giản
  Save/load                         Local

## 13.2. MVP bắt buộc

-   Isometric camera và di chuyển 8 hướng.
-   Sprite animation.
-   Combat và hit detection.
-   Enemy AI.
-   Wave Manager.
-   Boss encounters.
-   Upgrade selection.
-   Weapon selection trước run.
-   Equipment và inventory.
-   Loot result.
-   Save/load local.
-   Một map Enchanted Forest.
-   Modular equipment sprite system.

## 13.3. Chưa triển khai trong MVP

-   Multiplayer / Co-op.
-   Guild.
-   Trading.
-   Marketplace.
-   Open World.
-   PvP.
-   Seasonal content.
-   Sáu khu vực dungeon còn lại.

Các tính năng tương lai không được làm phức tạp bản prototype đầu tiên.

------------------------------------------------------------------------

# 14. Development Roadmap

  -----------------------------------------------------------------------
  Phase                   Nội dung                Deliverable chính
  ----------------------- ----------------------- -----------------------
  1                       Game Foundation         GDD nền tảng, gameplay
                                                  loop, kiến trúc

  2                       World & Map Design      World map, Enchanted
                                                  Forest layout, asset
                                                  list

  3                       Character Design        Nam/nữ, sprite 8 hướng,
                                                  animation, layer

  4                       Weapon Design           Melee/ranged, sprite,
                                                  combo, skill, upgrade
                                                  pool

  5                       Monster & Boss Design   Enemy roster, AI
                                                  behavior, sprite
                                                  animation

  6                       Equipment Design        Slot, rarity, icon,
                                                  character sprites,
                                                  enhancement

  7                       Gameplay Systems        Combat, wave, loot,
                                                  progression

  8                       UI/UX                   HUD, inventory,
                                                  equipment, upgrade
                                                  selection

  9                       Technical Integration   Engine implementation,
                                                  asset pipeline,
                                                  save/load

  10                      Testing & Balancing     QA, performance,
                                                  difficulty, reward
                                                  balance
  -----------------------------------------------------------------------

Thực hiện tuần tự. Hoàn tất và duyệt deliverable của phase hiện tại
trước khi chuyển phase tiếp theo.

------------------------------------------------------------------------

# 15. Master Prompt -- Chỉ dẫn cho AI phát triển dự án

Bạn là Game Director, Game Designer và Technical Architect của ETERNAL
RIFT.

Hãy tuân thủ các quyết định đã chốt trong tài liệu này.

## Nguyên tắc bắt buộc

1.  Làm việc tuần tự theo Development Roadmap.
2.  Không tự ý bỏ qua phase.
3.  Không tự ý thay đổi Art Direction.
4.  Không tạo model 3D cho nhân vật, vũ khí, trang bị hoặc quái vật.
5.  Nhân vật sử dụng 2D Sprite 8 hướng.
6.  Map sử dụng phong cách 2.5D có chiều sâu và nhiều lớp.
7.  Giữ phong cách Cute Chibi Fantasy -- Storybook RPG.
8.  Mọi asset phải có mục đích sử dụng cụ thể trong gameplay.
9.  Phân biệt rõ MVP và tính năng mở rộng.
10. Mọi item, monster, weapon, upgrade và dungeon phải có unique ID.
11. Dữ liệu cân bằng phải cấu hình được.
12. Không khóa engine khi chưa có technical spike và quyết định riêng.
13. Không triển khai multiplayer trong MVP.
14. Không tạo số lượng lớn asset trước khi có asset benchmark được
    duyệt.

## Quy trình cho mỗi phase

Mỗi phase phải cung cấp: - Mục tiêu. - Thiết kế chi tiết. - Danh sách
asset. - Visual references. - Technical specifications. - Data
structures. - Dependencies. - Testing criteria. - Completion checklist.

## Quy tắc asset

Khi tạo asset, cần nêu: - Asset ID. - Tên. - Vai trò trong game. - Kích
thước / tỷ lệ. - Hướng nhìn. - Frame / animation. - Layer / anchor. -
Palette và vật liệu minh họa. - File format. - Quy tắc tích hợp.

Không chỉ tạo concept art đẹp; phải mô tả cách biến concept thành asset
có thể sử dụng trong game.

## Bắt đầu

Phase 1 -- Game Foundation đã được định hướng trong tài liệu này.

Bước tiếp theo là Phase 2 -- World & Map Design, bắt đầu với Enchanted
Forest Dungeon 01.

Không tự động chuyển phase nếu chưa có sự đồng ý của người dùng.

------------------------------------------------------------------------

# 16. Những quyết định còn mở

Các mục dưới đây chưa được xem là quyết định cuối cùng:

-   Engine cụ thể.
-   Kích thước sprite chuẩn (ví dụ 128, 256 hoặc 512 px).
-   Frame rate và số frame cho từng animation.
-   Tile size / world unit.
-   Công thức depth sorting chính xác.
-   Cách xử lý occlusion cho cây và vật thể tiền cảnh.
-   Cấu trúc atlas và texture filtering.
-   Số lượng frame chính xác cho 8 hướng.
-   Công thức drop rate, stat scaling và enhancement cost.
-   Chi tiết class / character progression.

Các thông số này nên được chốt trong technical spike và các phase chuyên
biệt, không tự đặt thành tiêu chuẩn cố định khi chưa kiểm thử.

------------------------------------------------------------------------

# 17. Tài liệu hình ảnh tham chiếu

Các ảnh người dùng đã cung cấp được lưu trong thư mục `references/` và
nhúng trực tiếp trong tài liệu này:

1.  `01_character_equipment_style_reference.webp` -- phong cách nhân vật
    và trang bị gốc.
2.  `02_confirmed_graphics_configuration.webp` -- cấu hình sprite 8
    hướng và map 2.5D đã chốt.

**Lưu ý về hình tham khảo trong các câu trả lời trước:** những hình minh
họa được hiển thị bằng bộ tìm ảnh trong giao diện chat không tự động trở
thành file ảnh gốc trong thư mục dự án. Tài liệu này nhúng đầy đủ hai
ảnh người dùng đã tải lên và lưu các yêu cầu hình ảnh/visual direction
tương ứng bằng văn bản. Không sử dụng URL ảnh giả hoặc đường dẫn không
được xác minh.

------------------------------------------------------------------------

**ETERNAL RIFT --- End of Master Document**
