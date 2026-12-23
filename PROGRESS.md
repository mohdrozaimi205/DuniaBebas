# PROGRESS — Dunia Bebas

Kemaskini terakhir: 22 Disember 2026

## Status: FASA 5 siap, menunggu "teruskan" daripada Abang Mie

### FASA 5 — Jenayah: polis, tahap dikehendaki & rompak bank ✅
**Tahap dikehendaki 1–5 bintang** (`src/crime/wanted.ts`)
- Setiap jenayah ada mata, dan bintang naik ikut jumlah mata. Jenayah yang dikira:
  - curi kenderaan, rampas kenderaan, langgar pejalan kaki
  - serang orang, serang polis, rempuh atau curi kereta polis
  - serangan kuasa, rompak bank
- Saksi:
  - Polis nampak: bintang serta-merta.
  - Orang awam nampak: mereka menelefon polis, bintang datang 3 saat kemudian (6 saat jika bertopeng).
  - Tiada saksi: tiada bintang.
  - Langgar kenderaan dikira hanya jika polis sendiri nampak.
- HUD: bintang di bawah wang, dengan status "POLIS NAMPAK ANDA" atau "Polis mencari… %". Bintang berkelip semasa polis mencari.
- Lepas diri: jika polis tidak nampak anda selama 15–35 saat (ikut tahap), tahap hilang. Bangunan menghalang pandangan polis.

**Polis** (`src/crime/police.ts`)
- Peronda biasa: 2–4 kereta polis memandu dalam trafik.

| Tahap | Tindak balas |
|---|---|
| 1★ | 2 kereta |
| 2★ | 3 kereta |
| 3★ | 4 kereta + sekatan jalan di hadapan kereta pemain |
| 4★ | 5 kereta + van Unit Khas (rekaan) |
| 5★ | 6 kereta + helikopter dengan lampu suluh |

- Jumlah kereta polis dihadkan ikut preset grafik (4 hingga 8).
- Kereta polis:
  - Mengejar ikut jalan, dan terus ke arah anda bila dekat dan nampak. Boleh merempuh.
  - Unit baharu muncul di luar pandangan kamera.
  - Bila anda berjalan kaki atau berhenti, anggota turun dan berlari ke arah anda.
- Ditahan:
  - Bar "DITAHAN POLIS" penuh jika anda perlahan dekat anggota, dan anda DITANGKAP. Lari laju untuk melepaskan diri.
  - Jika melawan, anggota memukul dengan belantan (gaya kartun, tiada darah).
- Helikopter:
  - Lampu suluh mengekori dengan lambat. Berlindung di bawah bumbung atau kaki lima supaya tidak dikesan.
  - Ada bunyi kipas dan lampu navigasi berkelip.
- Siren polis terdekat berbunyi dari kiri atau kanan, ikut arah kereta.

**Ditangkap & klinik**
- Ditangkap: skrin DITANGKAP, kemudian anda dilepaskan di Balai Polis Seri Bayu (Jalan Bendahara).
  - Denda 10% wang (min RM 50).
  - Menyerah: separuh denda.
- Nyawa 0: skrin PENGSAN, kemudian anda dirawat di Klinik Sejahtera (bayaran RM 150).
- Punca cedera: pukulan belantan, dan pelanggaran kuat semasa memandu.
- Nyawa pulih perlahan bila tidak dikehendaki.

**Rompak bank** (`src/crime/heist.ts`), di Bank Seri Bayu, Persiaran Pantai
- Tekan E di pintu bank untuk mula.
- Kekal dekat pintu 12 saat sehingga beg penuh (RM 3,000–6,000).
- Penggera berbunyi dan orang ramai lari. Polis dimaklumkan selepas 6 saat (3 bintang).
- Lari awal: beg separa. Lari terlalu awal: beg kosong.
- Wang hanya jadi milik anda selepas polis berhenti mencari. Ditangkap atau pengsan: beg dirampas.
- Bank ditutup 6 minit selepas setiap rompakan.

**Alat (kekunci 1–4) & menyamar**
- 1 Tumbuk:
  - Orang dewasa jatuh sebentar (kartun).
  - Anggota polis juga boleh jatuh, tetapi itu jenayah serang polis.
  - **Kanak-kanak tidak boleh jadi sasaran:** tumbukan tidak kena, mereka hanya lari.
- 2 Bom asap:
  - 3 biji; satu lagi setiap 75 saat.
  - Awan 7 m menghalang pandangan polis selama 14 saat.
- 3 Topeng: saksi lambat melapor. Buang topeng tanpa dilihat: -1 bintang.
- 4 Menyerah: ditangkap dengan separuh denda.
- Tukar baju di Butik Gaya (E, RM 40). Jika polis tidak nampak: -2 bintang.
- Tukar kenderaan tanpa dilihat: polis hilang jejak lebih cepat.
- Peta besar (M):
  - Menunjukkan Bank, Balai Polis, Klinik dan Butik.
  - Polis berkelip merah/biru, sekatan jalan oren, helikopter putih.

### Ujian FASA 5
- Semakan:
  - `npx tsc --noEmit` bersih.
  - `npm test`: **71/71 lulus** (11 baharu dalam tests/fasa5.test.ts).
  - `npm run build` berjaya.
- Ujian dalam game (simulasi serentak `__dunia.simulate`):
  - Polis tiba ~12 s, anggota turun dan menggari. DITANGKAP, kemudian dibawa ke balai dengan denda RM 50.
  - Sekatan jalan dipasang ~70 m di hadapan kereta pemain.
  - Helikopter mengikut pemain, dan lampu suluh mengesan pemain.
  - Rompak bank: beg penuh RM 5,150 tepat ketika anggota tiba. Bila bebas, wang masuk.
  - Tumbuk: orang dewasa jatuh dan jenayah direkod; kanak-kanak lari, tidak jatuh.
  - Bom asap menghalang pandangan polis.
  - Buang topeng tanpa dilihat: -1★. Tukar baju di butik: -2★.
- **Ujian 10 minit:**
  - 23 kejaran dan 10 kali terlepas.
  - Tiada ralat.
  - Kenderaan tetap 39 dan unit polis tetap.
  - Memori JS 75–124 MB, naik turun tanpa bocor.

### Prestasi FASA 5 (diukur benar, Laptop L **guna bateri**, GPU AMD terbina, panel sempit)
| Preset | Resolusi | Kejaran 5★ + helikopter | Tenang |
|---|---|---|---|
| Rendah | 603×720 | 9.1 ms (~110 FPS) | 9.8 ms (~102) |
| Sederhana | 754×900 | 15.6 ms (~64 FPS) | 15.5 ms (~65) |
| Tinggi | 905×1080 | 22.6 ms (~44 FPS) | 22.3 ms (~45) |
| Ultra | 1142×1362 | 34.4 ms (~29 FPS) | 34.2 ms (~29) |

- Angka lebih rendah daripada FASA 4.1 sebab laptop guna bateri. FASA 4.1 diukur dengan pengecas.
- Kejaran polis tidak menambah kos lukisan yang boleh diukur.
- **Laptop D belum diuji.**

### Had FASA 5 (jujur)
- Polis tidak menembak (aksi arked tanpa senjata api). Polis hanya mengejar, merempuh, memukul dengan belantan dan menggari.
- Kereta polis kadang-kadang tersangkut di kaki lima. Ia akan berundur, atau muncul semula di luar pandangan.
- Bank tiada bahagian dalam: rompakan berlaku di pintu depan (kaki lima).
- Sekatan jalan menutup bahagian tengah jalan sahaja; kereta boleh mencelah di tepi.
- Simpan permainan (wang dan lain-lain) belum ada. Ia dirancang untuk FASA 9.


### FASA 4.1 — Gaya watak blok & dialog orang ramai (permintaan Abang Mie) ✅
- **Gaya blok**:
  - Semua watak dibina daripada kotak: pemain, 20 watak pilihan, orang ramai, pemandu dan pesakit tugas.
  - Kepala kiub dengan mata, kening, mulut dan hidung kotak. Rambut pendek dan panjang, serta tudung, juga kotak.
  - Uniform, topi, caping, jubah dan lambang superhero juga versi kotak.
  - Reka bentuk dan perkadaran sendiri, warna rata. Tiada tekstur atau watak daripada game lain.
- Menu **Gaya watak** baru: *Blok (kotak)* ialah lalai, atau *Licin (realistik)* untuk gaya lama. Bila ditukar, game dimuat semula.
- **Dialog orang ramai** (`src/npc/speech.ts`): gelembung cakap putih di atas kepala, dengan panggilan (Abang, Kakak, Pak Cik, Mak Cik, Adik).
  - Orang bersembang sendiri, dan ayatnya ikut waktu (pagi, tengah hari, petang, malam) dan cuaca (hujan, ribut, jerebu, cerah). Kanak-kanak ada ayat sendiri.
  - Bila pemain dekat, orang menegur ikut watak pemain. Contoh: "Selamat petang, tuan." untuk polis, atau "Wah! Helang Merah!" untuk superhero.
  - Reaksi:
    - lari: "Tolong!" (gelembung merah)
    - jatuh dan bangun: "Aduh!"
    - nyaris dilanggar: "Woi! Perlahan sikit!"
    - dihon: "Ya, ya, sabar!"
    - nampak kuasa: "Wah, hebatnya!"
  - Tekan **E** dekat seseorang untuk **sembang**: orang itu berhenti, pandang pemain dan bercakap. Ada juga petua game, contohnya "Kalau sesat, tekan M untuk tengok peta."
  - Gelembung yang bertindih ditolak ke atas supaya semuanya boleh dibaca. Maksimum 6 gelembung pada satu masa. Gelembung pudar bila jauh (lebih 30 m).
- Ujian:
  - 59 ujian lulus. 8 ujian baru: semua bahagian ialah kotak, ketinggian, 11 tulang, 20 watak gaya blok, gaya licin masih ada, ayat dialog, tegur ikut watak, panggilan.
  - Simulasi 10 minit: 228 ayat dipapar (~1 setiap 2.6 saat), elemen gelembung kekal 6, heap JS naik turun biasa.
  - Sembang dengan E diuji: gesaan "E — sembang" muncul, orang berhenti (idle) dan menjawab.
- Prestasi:
  - Diukur dengan pengecas dipasang, GPU AMD terbina, panel browser yang sempit (resolusi lebih kecil daripada 1080p penuh), pandangan Persiaran Pantai.
  - Segi tiga Sederhana turun daripada 457 ribu kepada 421 ribu kerana orang ramai kotak lebih ringan.

  | Preset | Resolusi panel | Masa render | FPS (anggaran dari masa render) |
  |---|---|---|---|
  | Rendah | 603×720 | 3.8 ms | ~260 |
  | Sederhana | 754×900 | 6.6 ms | ~150 |
  | Tinggi | 905×1080 | 9.8 ms | ~100 |
  | Ultra | 1142×1362 | 13.7 ms | ~73 |

  - Laptop D belum diuji.
- Had: dialog ialah teks sahaja. Suara sebenar dirancang untuk FASA 6. NPC belum menjawab soalan pilihan; satu ayat bagi setiap sembang.

### FASA 4 — Watak: orang awam, beruniform, superhero & kuasa ✅
- **Skrin PILIH WATAK** (butang di menu utama, `src/ui/charselect.ts`):
  - Pratonton 3D berpusing (seret dengan tetikus untuk pusing).
  - 3 tab: Orang Awam, Beruniform, Superhero.
  - Pilihan rupa:
    - jantina lelaki atau perempuan
    - 7 warna kulit
    - rambut pendek, panjang atau botak (tudung untuk perempuan, dengan 8 warna tudung)
    - warna rambut
    - tinggi badan
  - Orang awam boleh pilih warna baju dan seluar. Uniform dan kostum superhero tetap.
  - Pilihan disimpan dalam browser, jadi watak kekal bila game dibuka semula.
- **20 watak** (`src/characters/roles.ts`):
  - Orang awam:

    | Watak | Kenderaan / pakaian |
    |---|---|
    | Pelajar | Motosikal |
    | Pekerja pejabat | Kemeja dan tali leher |
    | Peniaga | Van, apron |
    | Penghantar makanan | Motosikal, beg kotak "BayuMakan" (rekaan) |
    | Pelancong | Topi, kamera |
    | Mekanik | Pikap, overall |
    | Petani | Pikap, caping |

  - Beruniform: polis, bomba, paramedik, tentera, pengawal pantai, kastam, pengawal keselamatan.
    - Setiap satu ada uniform, topi atau topi keledar, dan lencana rekaan.
    - Setiap satu ada kenderaan sendiri: kereta peronda, jentera bomba (dengan tangga), ambulans, pikap tentera, SUV kastam, motosikal keselamatan dan bot peronda pantai.
  - Superhero asli (nama dan kostum rekaan sendiri, berjubah, topeng dan lambang dada):

    | Superhero | Kuasa |
    |---|---|
    | Helang Merah | Terbang |
    | Kilat Bayu | Lari pantas |
    | Gagah Besi | Kekuatan luar biasa |
    | Petir Senja | Kawal petir |
    | Puteri Minda | Telekinesis |
    | Perisai Nur | Perisai tenaga |

- **Kuasa** (`src/powers/powers.ts`) — tekan **Q**. Setiap kuasa ada kesan visual, bar tenaga ungu dan cooldown:
  - Terbang:
    - Q untuk terbang atau mendarat.
    - Space naik, Ctrl turun, Shift laju (46 m/s).
    - Badan condong ke depan semasa terbang.
  - Lari pantas: kelajuan ×3.6 (~27 m/s), dengan percikan kuning dan kamera melebar.
  - Kekuatan luar biasa:
    - Lompat 5 m.
    - Q untuk hentak tanah: gelang gegaran dan debu, kereta dalam 15 m tercampak, orang dewasa jatuh.
  - Kawal petir:
    - Bidik dengan kamera (ada tanda bidik), kemudian Q untuk panah petir.
    - Kesannya: langit berkilat, kereta terangkat dan rosak.
  - Telekinesis:
    - Tahan Q untuk angkat kereta yang dibidik (aura ungu).
    - Lepas Q untuk baling kereta.
  - Perisai tenaga: kubah bercahaya yang menolak kereta dan orang.
- **Tugas setiap watak** (`src/missions/`):
  - Tekan **J** untuk mula atau batal tugas. Tekan **E** untuk tindakan.
  - Ada penanda bercahaya, titik merah jambu di peta mini, panel tugas, jarak dan bar kemajuan.
  - Setiap tugas ada ganjaran RM35–RM100. Sesetengah tugas ada had masa.
  - Contoh:
    - Bomba: padam api dengan pancutan air.
    - Paramedik: rawat pesakit, kemudian hantar ke klinik.
    - Pengawal pantai: ronda pelampung dengan bot.
    - Helang Merah: terbang melalui gelang udara.
    - Petir Senja: hidupkan semula kabinet elektrik dengan petir.
    - Mekanik: baiki kereta berasap.
- **Kenderaan sendiri**:
  - Diletak berhampiran bila watak dipilih (titik hijau di peta mini). Tekan **K** untuk panggil semula.
  - Kenderaan perkhidmatan ada lampu siren berkelip. Tekan **G** untuk siren berbunyi, dan trafik di depan akan beri laluan.
- **Kanak-kanak dalam orang ramai** (~8%): lebih kecil dan berjalan bersama orang dewasa.
  - **Tidak pernah menjadi sasaran**: kereta menolak mereka ke tepi (tidak jatuh), dan kuasa hanya buat mereka lari.
  - Tiada jenayah direkod untuk kanak-kanak.
- Bunyi baru (Web Audio, tiada fail): siren polis/ambulans, angin terbang, dengung perisai, petir, hentakan, pancutan air, loceng tugas.
- Pembetulan semasa ujian:
  - Skrin pilih watak rosak bila dibuka kali kedua. Kini guna kanvas baharu setiap kali.
  - Panah petir kini selamat bila sasaran terlalu dekat.
  - Api bomba tidak kelihatan. Kini ada nyalaan api yang mengecil bila disembur.

### Ujian FASA 4
- `npm test`: 51 ujian lulus. 12 ujian baru:
  - bilangan watak 7/7/6, enam kuasa, setiap watak ada tugas dan kenderaan
  - data rosak dibaiki
  - uniform tidak boleh ditukar warna
  - pakaian menambah aksesori
  - kenderaan perkhidmatan sah dan tidak masuk trafik
  - tenaga dan cooldown kuasa
  - semua tugas sah
  - langkah tugas: kenderaan, tahan E, kuasa, masa tamat, gelang udara
- Diuji dalam game:
  - Kuasa:

    | Kuasa | Hasil |
    |---|---|
    | Terbang | Naik 24 m, laju 46 m/s |
    | Lari pantas | 27 m/s |
    | Lompat kuat | 5 m |
    | Hentak tanah | 3 kereta tercampak |
    | Petir | Kereta terangkat 2 m, rosak 28% |
    | Telekinesis | Kereta diangkat, kemudian dibaling 9 m |
    | Perisai | Aktif, tenaga berkurang |

  - Tugas bomba siap dan mendapat +RM100.
- Tangkapan skrin semua 20 watak, skrin pilih watak, terbang, petir, telekinesis, perisai, kereta polis dan api bomba.
- Ujian kestabilan 10 minit masa game:
  - 10 watak bertukar setiap minit, kuasa dipakai setiap 4 saat, skrin pilih watak dibuka dan ditutup.
  - Tiada ralat, tiada NaN.
  - Memori GPU stabil (geometri 91, tekstur 31, tidak bertambah selepas 15 tukaran lagi).
  - Heap JS naik turun biasa (125–216 MB, dikutip semula oleh pemungut sampah).

### Prestasi FASA 4 (diukur benar)
- Laptop L sedang guna **bateri** (mod Balanced) semasa ukuran ini, dan browser guna GPU AMD terbina.
- Dalam keadaan yang sama, FASA 3 juga diukur semula. Kedua-dua versi hampir sama, jadi FASA 4 tidak menambah beban grafik. Angka lebih rendah daripada jadual FASA 3 kerana laptop guna bateri, bukan kerana game.

| Preset | FASA 3 (diukur semula) | FASA 4 | Draw call |
|---|---|---|---|
| Rendah | 12.2 ms | 12.4 ms (~69 FPS termasuk logik) | 70 |
| Sederhana | 19.6 ms | 19.5 ms (~46 FPS) | 94 |
| Tinggi | 25.9 ms | 26.8 ms (~34 FPS) | 107 |
| Ultra | 26.7 ms | 31.3 ms (~30 FPS) | 107 |

- Logik game (fizik, trafik, orang ramai, kuasa, tugas): ~2.2 ms setiap frame.
- **Belum diukur:** Laptop L dengan pengecas dan GPU NVIDIA, serta Laptop D. Sila tekan F3 dalam game untuk lihat FPS sebenar.

### Had FASA 4 (jujur)
- Setiap superhero ada **satu** kuasa sahaja. Kekunci 1–4 belum digunakan (dirancang untuk alat dalam FASA 5).
- Tugas masih ringkas: satu tugas bagi setiap watak, berulang. Tiada cerita bersambung.
- Orang ramai hanya lari atau jatuh bila kuasa dipakai. Polis belum bertindak balas (FASA 5 — Jenayah).
- Uniform guna lencana rekaan berbentuk mudah, tiada tulisan pada lencana.
- Pancutan air bomba ialah zarah, bukan simulasi air sebenar.
### FASA 3 — Bandar hidup ✅
- **Orang ramai** (`src/npc/`):
  - 4 jenis badan: lelaki rambut pendek, perempuan rambut panjang, perempuan bertudung, lelaki botak. Warna kulit, baju, seluar dan rambut rawak. Saiz badan berbeza sedikit.
  - Jumlah ikut preset: Rendah 60, Sederhana 130, Tinggi 200, Ultra 280 orang aktif.
  - Dilukis dengan InstancedMesh. Animasi berjalan, lari dan duduk dikira dalam GPU (vertex shader), jadi beratus orang perlu kira-kira 8 draw call sahaja. Bayang ikut animasi.
  - Dua tahap butiran: dekat ~7 ribu bucu (ada muka), jauh ~2.4 ribu bucu. Orang di luar skrin tidak dilukis.
  - Laluan pejalan kaki: kaki lima keliling setiap blok, lintasan zebra di simpang, persiaran pantai, pantai (masuk ikut bukaan pagar) dan Dataran. 1150 titik laluan.
  - Tingkah laku:
    - Berjalan di kaki lima dan tunggu di lintasan sehingga tiada kereta.
    - Duduk di kedai mamak dan bangku Dataran.
    - Berpayung bila hujan.
    - Mengelak ke tepi bila kereta laju menghampiri atau pemain membunyikan hon.
    - Bila dilanggar: jatuh, baring 3–5 saat, bangun dan lari. Jika pemain yang melanggar, peristiwa `langgar_pejalan` direkod (untuk polis dalam FASA 5).
    - Lari bila berlaku jenayah berdekatan.
  - Lebih ramai orang pada waktu siang dan petang, kurang pada lewat malam. Kereta trafik brek untuk pejalan kaki.
- **Siang/malam** (`src/world/clock.ts`, `sky.ts`):
  - 1 minit sebenar = 1 jam dalam game. Matahari terbit 7:10, terbenam 19:20 (waktu Malaysia).
  - Matahari bergerak di langit; bulan dan bintang pada waktu malam.
  - Waktu malam: tingkap bangunan dan papan tanda menyala, lampu jalan menerangi jalan (lampu sebenar berdekatan dengan kamera + bulatan cahaya), lampu kereta.
  - Menu **Waktu**: berjalan / kekal pagi / tengah hari / senja / malam.
- **Cuaca** (`src/world/weather.ts`):
  - 6 jenis: cerah, berawan, mendung, hujan, ribut petir, berjerebu. Bertukar sendiri secara beransur (~25 saat). Ribut lebih kerap waktu petang, macam di Malaysia.
  - Awan bergerak ikut angin, titisan hujan, jalan basah berkilat, kabus, kilat dan guruh, jerebu kekuningan.
  - Menu **Cuaca**: berubah sendiri atau pilih tetap.
- **Peta mini** (bawah kiri) berpusing ikut kamera. Ada anak panah pemain, kenderaan diletak (kuning) dan bot (biru). Zoom keluar bila laju. Tekan **M** untuk peta penuh dengan nama tempat.
- **Bunyi bandar** (Web Audio, tiada fail): bunyi trafik, ombak di pantai, burung waktu pagi, cengkerik waktu malam, hujan, angin, suara orang ramai (desir), guruh selepas kilat.

### Ujian FASA 3
- `npm test`: 39 ujian lulus. 13 ujian baru: jam, cuaca, graf laluan (bersambung, lintasan, tiada titik atas jalan raya), ketinggian pantai, bilangan bucu LOD watak.
- `npm run build`: berjaya. Tiada ralat dalam console.
- Simulasi automatik 5 minit (NPC + trafik + fizik):
  - 0.17% sampel NPC di atas jalan raya di luar lintasan; 0.31% bertindih dinding/tiang.
  - Tiada NPC tersangkut lebih 1 saat. NPC mengelak kenderaan 26 kali.
  - 1 orang dilanggar trafik (kereta perlahan di simpang).
  - Simulasi 2 minit untuk 130 NPC: 2.2 saat masa CPU (~0.3 ms setiap frame).
- Diperiksa dengan tangkapan skrin: siang, malam, hujan, payung, duduk di mamak, jatuh bila dilanggar, peta mini, peta penuh.

### Prestasi FASA 3 (diukur benar)
GPU AMD Radeon terbina (bukan NVIDIA), panel browser app Claude, pandangan Persiaran Pantai (orang ramai + trafik + langit + cuaca):

| Preset | Resolusi | NPC aktif / dilukis | Petang cerah | Malam hujan | Draw call | Segi tiga |
|---|---|---|---|---|---|---|
| Rendah | 960×720 | 60 / 15 | 2.8 ms (~357 FPS) | 2.8 ms (~357 FPS) | 61 | 192 ribu |
| Sederhana | 1200×900 | 130 / 40 | 7.8 ms (~128 FPS) | 7.9 ms (~127 FPS) | 85 | 468 ribu |
| Tinggi | 1280×960 | 200 / 96 | 11.6 ms (~86 FPS) | 12.1 ms (~83 FPS) | 100 | 613 ribu |
| Ultra | 1280×960 | 280 / 148 | 12.7 ms (~79 FPS) | 13.7 ms (~73 FPS) | 103 | 797 ribu |

- Kerja CPU NPC: 0.1–0.4 ms setiap frame.
- Pantulan langit dijana semula setiap beberapa saat bila matahari bergerak: ~7.5 ms sekali (dulu 32 ms, sekarang penjana diguna semula).

**Belum diuji:**
- Laptop L dengan NVIDIA dalam Chrome/Edge biasa.
- Laptop D langsung. Ini fasa paling berat setakat ini, jadi Laptop D patut cuba preset Rendah dahulu.

### Had FASA 3 (jujur)
- **Tiada kanak-kanak** dalam orang ramai buat masa ini (hanya dewasa).
- **NPC tiada badan fizik**: pemain berjalan kaki boleh menembusi mereka, tetapi NPC akan ke tepi.
- **NPC belum bercakap.** Suara dan reaksi kepada suara pemain dibuat dalam FASA 6.
- **Lampu jalan**: hanya 4–8 lampu berdekatan kamera beri cahaya sebenar (ikut preset). Yang lain guna bulatan cahaya palsu atas jalan.
- **Lampu isyarat** belum ada. Pejalan kaki tunggu sehingga jalan kosong (paling lama 10 saat).
- Hujan tidak masuk ke bawah bumbung secara tepat. Hujan berhampiran kaki lima mungkin nampak sedikit.
- Kepadatan orang tidak berubah serta-merta bila preset ditukar. Perlu muat semula (ada butang dalam menu).
### FASA 2 — Kenderaan ✅
- **Data modular** `src/data/vehicles.json`: 8 jenis kenderaan (sedan, hatch, SUV, teksi, pikap, van, motosikal kapcai, bot laju) dengan saiz, jisim, kuasa enjin, had laju, brek, stereng, roda dan senarai warna. Jenis baru boleh ditambah di sini sahaja. Data disemak oleh `validateSpec`.
- **Model licin dijana kod** (`src/vehicles/models.ts`): profil sisi bulat, badan melengkung (tumblehome), normal licin, lubang tayar, cermin gelap, lampu, roda dengan rim. Teksi dua-tona dengan papan tanda bumbung. Cat clearcoat pada preset Tinggi/Ultra.
- **Pemanduan sebelah kanan** (Malaysia): pemandu dan pintu di sebelah kanan.
- Semua kenderaan dilukis dengan InstancedMesh: 3 draw call bagi setiap jenis + 1 untuk semua roda.
- **Fizik** (`src/vehicles/vehicle.ts`):
  - Kereta & motosikal guna pengawal roda Rapier (suspensi, geseran, brek tangan untuk drift).
  - Motosikal kekal tegak dan condong ikut selekoh. Ada pembetul junam supaya tak buat wheelie sampai terbalik.
  - Kereta terbalik akan ditegakkan semula selepas 2.5 saat.
  - Bot: apungan 4 titik ikut formula ombak yang sama dengan shader laut, tujahan dari buritan, rintangan sisi (lunas), tertambat di jeti bila tiada pemandu.
  - Kerosakan ikut hentaman. Asap bila nyawa kenderaan < 45%. Enjin mati bila nyawa 0 atau kereta masuk air dalam.
- **Curi / masuk / keluar** (F):
  - Kereta berkunci: animasi pecah tingkap, bunyi kaca, penggera berbunyi 25 saat.
  - Motosikal: "hidupkan wayar".
  - Kenderaan trafik: rampas. Kereta berhenti, pemandu ditarik keluar, menjerit (sari kata, cth "Hoi! Kereta aku!") dan lari menjauhi pemain.
  - Keluar hanya bila perlahan (< 22 km/j). Sistem cari tempat kosong di sisi/belakang/depan. Keluar dari bot terus ke jeti jika berdekatan.
- **Peristiwa jenayah** (`src/core/events.ts`): `curi_kenderaan`, `rampas_kenderaan`, `langgar_kenderaan` direkod dengan kedudukan & masa. FASA 5 (polis & tahap dikehendaki) akan guna ini.
- **Trafik AI** (`src/vehicles/traffic.ts`):
  - Graf jalan ikut grid bandar, pandu di lorong kiri.
  - Belok rawak di simpang dan perlahan sebelum membelok.
  - Brek bila ada kenderaan atau pemain di depan. Hon bila tersekat lama.
  - Undur sendiri bila tersangkut. Yang rosak atau tersangkut jauh dari pemain diletak semula.
  - Lampu dihidupkan (waktu senja).
  - Jumlah ikut preset: Rendah 8, Sederhana 14, Tinggi 20, Ultra 28. Kenderaan diletak 10–22 ditambah 4 di tepi Jalan Pantai berhampiran tempat mula.
- **Kamera kejar**: jarak ikut saiz kenderaan, kembali ke belakang kenderaan bila tetikus tak digerakkan, FOV melebar ikut laju.
- **HUD**: meter laju km/j, nama kenderaan, bar nyawa kenderaan, arahan F, sari kata.
- **Bunyi** (`src/audio/sfx.ts`, Web Audio, tiada fail): enjin (nada ikut gear/laju), hon (H), penggera berkurang ikut jarak, kaca pecah, pintu, hentaman, hon trafik.
- **Dunia**:
  - Jeti kayu di x=0 (sejajar bukaan pagar persiaran) dengan 3 bot.
  - Dasar laut menjunam ke -5 m selepas z=160 supaya bot boleh terapung. Sempadan laut dibuka ke z=620.
  - Pemain berjalan kaki tak boleh masuk air dalam. Jika tenggelam, pemain dibawa ke pantai.
- Kawalan: W/S pecut/brek-undur, A/D stereng, Space brek tangan, H hon, L lampu, F keluar.

### Ujian FASA 2
- `npm test`: 26 ujian lulus. Ujian baru: data kenderaan sah dan mengesan data rosak, graf jalan simetri, lorong kiri, julat ketinggian ombak.
- `npm run build`: berjaya. Tiada ralat dalam console semasa main.
- Ujian simulasi automatik (fizik dijalankan terus tanpa render):
  - Trafik 3 minit: 0.4% masa di luar jalan, tiada tersangkut kekal, tiada terbalik. 0.21–0.26 ms bagi setiap langkah fizik (14 kenderaan trafik).
  - Curi kereta diletak: pecah tingkap → penggera → peristiwa `curi_kenderaan` → memandu. 0–100 km/j dalam 4.7 saat.
  - Rampas kereta trafik: kereta berhenti 3.7 m di depan pemain (tanpa undur) → pemandu lari + sari kata → peristiwa `rampas_kenderaan`.
  - Motosikal: dicuri, ditunggang, penunggang duduk dan condong.
  - Bot: naik dari jeti, 56 km/j, membelok, terapung stabil.
  - Keluar kenderaan: pemain diletak di tepi kenderaan dan boleh berjalan semula.

### Prestasi FASA 2 (diukur benar)
GPU AMD Radeon terbina (bukan NVIDIA), panel browser app Claude, pandangan Persiaran Pantai dengan kenderaan dan trafik:

| Preset | Resolusi | Masa render | Draw call | Segi tiga |
|---|---|---|---|---|
| Rendah | 603×720 | 2.7 ms (~370 FPS) | 52 | 228 ribu |
| Sederhana | 754×900 | 5.2 ms (~192 FPS) | 73 | 424 ribu |
| Tinggi | 905×1080 | 8.1 ms (~123 FPS) | 86 | 424 ribu |
| Ultra | 1142×1362 | 11.0 ms (~91 FPS) | 86 | 424 ribu |

**Belum diuji:** Laptop L dengan NVIDIA dalam Chrome/Edge biasa, dan Laptop D langsung.

### Had FASA 2 (jujur)
- **Saksi dan reaksi orang ramai** bila mencuri belum ada sebab belum ada NPC pejalan kaki. Akan dibuat dalam FASA 3 (NPC) dan FASA 5 (polis). Reaksi pemilik buat masa ini: pemandu yang dirampas menjerit dan lari, dan penggera berbunyi.
- **Radio dan minyak** belum dibuat. Dirancang untuk FASA 9 (radio perlukan muzik CC0).
- **Lampu isyarat** belum ada. Trafik kadang-kadang bergesel di simpang.
- **Berenang** belum ada.
- Kenderaan udara dan rel: FASA 9.
- Warna dua-tona teksi bercampur sedikit di garisan (kecerunan), bukan garisan tajam.

### FASA 1 — Asas ✅
- Projek: TypeScript + Vite 8 + Three.js r188 + Rapier 0.21 (fizik). TypeScript 5 (TS 7 rosak semasa dipasang di Windows).
- Watak pemain low-poly dengan animasi jalan/lari/lompat; Rapier character controller (naik bahu jalan, cerun, tak tembus dinding).
- Kamera orang ketiga dengan perlanggaran; FOV melebar bila lari pecut.
- Bandar rekaan "Seri Bayu" (12 blok): deretan rumah kedai berwarna pastel dengan kaki lima dan papan tanda asli, Restoran Mamak dengan meja di luar, masjid berkubah, Dataran dengan air pancut, hotel dan kolam, kondominium, menara pejabat, persiaran pantai, pantai berpasir, laut beralun, Menara Kembar rekaan dan gunung di latar.
- Langit fizikal + matahari senja (18:40, tetap) + IBL + kabus.
- Preset Rendah/Sederhana/Tinggi/Ultra; dikesan automatik daripada nama GPU; disimpan dalam localStorage.
- Resolusi dinamik (abaikan frame >100ms supaya tab yang dihadkan tak turunkan resolusi).
- Render ikut refresh rate skrin (rAF), fizik fixed 60Hz + interpolasi, had FPS pilihan (30/60/120/144).
- Kaunter FPS (F3): FPS, ms, Hz skrin, preset, resolusi, skala, draw call, segi tiga, GPU.
- HUD: jam, duit, nama lokasi ikut zon, bar nyawa & stamina (stamina berkurang bila lari pecut).
- Peringatan guna GPU NVIDIA jika browser guna grafik terbina.

### FASA 1.1 — Rupa lebih realistik (permintaan Abang Mie: "jangan nampak blok macam Minecraft")
- Watak baru (`src/characters/humanoid.ts`): bentuk manusia licin daripada kapsul, sfera dan lathe, dengan muka (mata, kening, hidung, bibir, telinga), rambut (pendek/panjang/botak/tudung) dan badan lelaki/perempuan. Semua bahagian digabung jadi **satu SkinnedMesh dengan 11 tulang**, jadi setiap watak perlu satu draw call sahaja. Ini asas untuk NPC ramai.
- `HumanAnimator` dikongsi pemain dan NPC (jalan, lari, lompat, rehat).
- Menara moden: bucu bulat (`roundedPrism`), tingkat berundur, tebing lantai setiap tingkat, sirip kaca, tembok parapet, mahkota dan menara tirus, serta kaki bangunan digelapkan (AO palsu).
- Rumah kedai: bumbung genting condong, tembok hadapan berhias dan cornice antara tingkat.
- Gunung kon tajam diganti dengan bukit bulat beralun. Batang pokok dan tiang lampu lebih licin. Bloom dan cahaya matahari dikurangkan supaya tak terlalu terang.

### Permintaan untuk fasa akan datang
- **FASA 3: NPC ramai.** Guna `buildHumanoid` dengan rupa rawak (kulit, baju, rambut, tudung, lelaki/perempuan). Sasaran mengikut preset: Rendah ~40, Sederhana ~80, Tinggi ~150, Ultra ~250 NPC aktif. Gunakan LOD (animasi dan kemaskini dikurangkan untuk NPC jauh) dan object pooling.

### Ujian FASA 1
- `npm test`: 19 ujian lulus (fixed timestep, had FPS, kesan GPU, refresh rate, resolusi dinamik, seed, zon).
- `npm run build`: berjaya. Tiada ralat dalam console.
- Ujian perlanggaran automatik: melintas jalan, naik bahu jalan, berhenti di depan kedai, lompat/mendarat, berjalan ke laut hingga sempadan.
- Ujian ketahanan: 10 minit masa game disimulasi (gerak, pecut, lompat, render). Heap JS 51.8 → 50.8 MB, geometri GPU 43 → 44, tiada crash.

### Prestasi yang diukur (benar, bukan anggaran)
Diukur di Laptop L dalam browser panel app Claude, yang menggunakan **GPU AMD Radeon terbina (bukan RTX 3050 Ti)**.
Kaedah: render berturut-turut + tunggu GPU siap (`readPixels`), skala 100%.

| Preset | Resolusi | Pandangan bandar | Pandangan pantai |
|---|---|---|---|
| Rendah | 960×720 | 2.5 ms (~398 FPS) | 1.9 ms (~538 FPS) |
| Sederhana | 1200×900 | 5.2 ms (~194 FPS) | 4.3 ms (~232 FPS) |
| Tinggi | 1280×960 | 8.2 ms (~122 FPS) | 7.3 ms (~138 FPS) |
| Ultra | 1280×960 (had saiz tetingkap) | 8.5 ms (~118 FPS) | 7.9 ms (~126 FPS) |

Bilangan: 65–68 draw call, ~90 ribu segi tiga, 438 pelanggar fizik.

Selepas FASA 1.1 (bangunan dan watak terperinci), GPU AMD terbina yang sama, tinggi render 1080:

| Preset | Resolusi | Jalan | Pandangan udara |
|---|---|---|---|
| Rendah | 603×720 | 3.8 ms (~262 FPS) | 2.4 ms (~419 FPS) |
| Sederhana | 754×900 | 5.9 ms (~170 FPS) | 4.8 ms (~209 FPS) |
| Tinggi | 905×1080 | 7.7 ms (~129 FPS) | 8.4 ms (~119 FPS) |

Setiap frame ~47 draw call. Segi tiga: ~134 ribu (Rendah) hingga ~240 ribu (Tinggi).

**Belum diuji:**
- Laptop L dengan GPU NVIDIA RTX 3050 Ti pada 1080p dalam Chrome/Edge biasa.
- Laptop D (i5-4210U, Cutefish/Debian 13). Belum diuji langsung.
- FPS sebenar dalam gelung rAF: panel browser app dihadkan kepada <3 frame sesaat (halaman kosong pun 0.4), jadi angka di atas diukur terus.

### Isu diketahui / nota
- Saiz JS ~5 MB (1.8 MB gzip), kebanyakannya Rapier WASM. Boleh dipecahkan kemudian.
- Kepadatan pokok, bangunan jauh, butiran laut dan jumlah trafik hanya berubah selepas muat semula (ada butang dalam menu).
- Repo: https://github.com/mohdrozaimi205/DuniaBebas (awam)
- Main di: https://mohdrozaimi205.github.io/DuniaBebas/
- Terbit automatik: `.github/workflows/deploy.yml`. Setiap push ke `main` akan jalankan ujian, build dan terbit ke Pages.
- Git dan GitHub CLI dipasang di Laptop L. Repo guna `core.longpaths=true` sebab laluan folder panjang.

- **Pembetulan (23 Dis 2026):** kaki watak nampak bersilang selepas turun motosikal/kereta. Punca: putaran sisi kaki dari pose tunggang tidak dikembalikan, dan arahnya terbalik. Kini kaki lurus semula bila berdiri/berjalan, dan pose motosikal buka kaki ke luar. Ujian baharu: tests/kaki.test.ts (60/60 lulus).

## Seterusnya
1. Abang Mie cuba PILIH WATAK di Laptop L (dengan pengecas, Chrome, GPU NVIDIA) dan Laptop D, kemudian laporkan FPS (F3).
2. FASA 6: suara (dialog bersuara, radio).

## Cara jalankan
```
npm install
npm run dev      # buka http://localhost:5173
npm test
npm run build    # hasil dalam dist/
```
