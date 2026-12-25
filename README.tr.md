<p align="center"><img src="app/icon.png" width="128" alt="Iris logosu"></p>

<p align="center"><a href="README.md">English</a> · <b>Türkçe</b></p>

# Iris

Iris, Kontra silah ve bıçak skinleri için Photoshop benzeri masaüstü çizim uygulaması (Windows, Electron).
35 CS2 silahının ve 22 CS2 bıçağının şablonu içinde gelir (yerel kurulumda CB Models 2026'nın 40 şablonu da). Katmanlarla çizersin, fotoğraf ve kendi fırçalarını eklersin, sonucu canlı 3D'de görürsün.
Bitince Blender'a hazır doku haritalarını dışa aktarırsın.

## Özellikler

- **Tüm silahların ve bıçakların şablonu.** 35 silah ve 22 bıçak (Karambit, M9 Bayonet, Butterfly, Talon…), her birinin sol ve sağ yüzü var. Her yüzde üç katman bulunur:
  - parça haritası: tıklayınca o parça seçilir;
  - şablon çizgileri;
  - gölge görünümü.
- **Katmanlar.**
  - 17 karışım modu, opaklık, gizle/göster, kilit, saydamlık kilidi;
  - kırpma maskesi; aşağı birleştirme, görünenleri birleştirme;
  - sürükleyerek sıralama;
  - katman stili: kontur, dış parıltı, gölge, renk kaplama.
- **Malzeme.** Her katmanın bir malzemesi var: boya, lake, metal, altın kakma, krom, kauçuk, ahşap, gravür, neon ya da özel.
  Bu malzemeler 3D önizlemede görünür ve dışa aktarılan haritalara yazılır:
  - metal / pürüzlülük / vernik,
  - kabartma,
  - ışıma.
- **Araçlar.** Kısayollar Photoshop'takiyle aynıdır.

  | Grup | Araçlar |
  |---|---|
  | Boyama | fırça (B), silgi (E), klonlama damgası (S), parmak (R), soldurma / yakma (O) |
  | Dolgu | degrade ve boya kovası (G): renk, desen ya da tüm parça |
  | Seçim | dikdörtgen / elips (M), serbest ve çokgen kement (L), parça seç / sihirli değnek (W) |
  | Düzenleme | taşı (V), serbest dönüştür (Ctrl+T) |
  | Diğer | damlalık (I), metin (T), şekil (U), el (H), yakınlaştır (Z) |
- **Parçaya kilitle.** Fırça, boyamaya başladığın silah parçasının dışına taşmaz.
- **Fırçalar.**
  - 13 hazır fırça;
  - PNG / JPG'den fırça;
  - Photoshop **.abr** içe aktarma (v1, v2, v6, v10 örnek fırçalar);
  - "seçimden fırça tanımla";
  - fırça ayarları: aralık, açı, yuvarlaklık, boyut / açı / opaklık titreşimi, saçılma, kalem basıncı.
- **Desenler.** 10 hazır desen (karbon, petek, kamuflaj, fırçalanmış metal, elmas plaka…). Görselden ya da seçimden yeni desen eklenebilir.
- **Ayarlamalar ve filtreler.** Hepsinde canlı önizleme var.
  - Ayarlamalar: parlaklık / kontrast, ton / doygunluk, düzeyler, renk dengesi, siyah beyaz, negatif, renk tonu.
  - Filtreler: gauss bulanıklığı, keskinleştirme, gürültü, kabartma, pikselleştirme.
- **Fotoğraf ekleme.** Sürükle-bırak, Ctrl+V ya da Dosya → Fotoğraf Yerleştir. Fotoğraf yeni bir katman olur ve serbest dönüştürme açılır.
- **Yüzler arası aynalama.** Sol yüzü sağa aynalayabilir ya da tek bir katmanı diğer yüze kopyalayabilirsin. Metinler ters dönmez.
- **Canlı 3D önizleme (F3).** Blender kitiyle aynı projeksiyonu kullanır. FPS görünümü ve üç ışık seçeneği var.
- **Geçmiş ve proje.** Geçmiş panelinden istediğin adıma dönebilirsin. Proje `.kskin` dosyasına kaydedilir; katmanlar korunur.
- **Silah parçalarına ayırma (Ctrl+Shift+K).** Bir katmanı ayrı katmanlara böler: dipçik, gövde, namlu, şarjör, kabza, dürbün, sürgü… Modelde gövdeyle tek parça olan dipçik, ayarlanabilir bir kesme noktasıyla ayrılır. Başka bir yeri ayırmak için Seçimi yeni katmana kes (Ctrl+Shift+J) kullanılır.
- **Katman stili.** Photoshop'taki gibi efekt listesi var ve her efektin kendi ayarları bulunur:
  - eğim ve kabartma, kontur (dışarıda / içeride / ortada);
  - iç gölge, iç parıltı;
  - renk, degrade ve desen kaplama;
  - dış parıltı, gölge;
  - hazır stiller: altın, krom, neon, gravür, çıkartma.
- **Fırça efektleri.**
  - Mod: çoğalt, bindirme, renk gibi karışım modları.
  - Renk dinamiği: ton, doygunluk, parlaklık ve ön plan / arka plan titreşimi.
  - Doku: desenle dokulu fırça.
- **Ek filtreler.**
  - Hareket bulanıklığı, dalga, glitch, kenar bul, posterleştir, eşik.
  - Skin için kenar aşınması ve kir / eskitme.
- **Normal resim.** Dosya → Yeni Boş Resim ile istenen ölçüde belge açılır (en fazla 8192 px); hazır ölçüler ve arka plan seçimi var. Resim dosyaları doğrudan açılabilir. Görüntü Boyutu ve Tuval Boyutu ile ölçü değiştirilir. Sonuç PNG, JPG ya da WebP olarak kaydedilir.
- **Tema.** Orta gri (Photoshop klasik, varsayılan), koyu ya da açık.
- **Dışa aktarma.** Şu dosyalar çıkar:
  - `skin`, `mtl`, `yukseklik`, `isima` ve `skin_bulanik` haritalarının `_SOL` / `_SAG` sürümleri;
  - `blender_uygula.py`;
  - modelin OBJ'si.

  Klasör Blender'da tek başına çalışır.

### v0.3'te gelenler

- **Katman grupları, katman maskeleri ve ayarlama katmanları.**
  - Gruplar iç içe olabilir. Ctrl+tık ile çoklu seçilir, sürükleyerek gruba atılır, gruplar açılıp kapanır.
  - Maske siyahla gizler, beyazla gösterir. `\` tuşu maskeyi düzenler; maskeler aç / kapa / uygula / sil seçenekleri var.
  - Ayarlama katmanları altındaki her şeyi bozmadan değiştirir: ton / doygunluk, düzeyler, parlaklık / kontrast, renk dengesi, siyah beyaz, negatif, posterleştir, eşik. Ayarları sonradan da değiştirilebilir.
- **Dönüştürme.** Serbest dönüştürmenin yanında perspektif ve çarpıtma (4×4 ızgara, hazır kemer / bayrak / şişkinlik) var.
- **Kalem aracı (P).** Bezier yollar çizilir. Yol konturlanır, doldurulur, seçime çevrilir ya da üstüne metin yazılır (yol üzerinde metin).
- **Degrade düzenleyici.** Durakları sürüklenir, renk ve opaklık durakları ayarlanır, hazır ve kendi degradelerin kaydedilir.
- **Görünüm.** Tuval döndürme (R), cetveller (Ctrl+R), kılavuzlar (cetvelden sürükle), ızgara (Ctrl+') ve hepsine yapışma.
- **Canlı simetri.** Fırça aynı yüzde, diğer yüzde ya da ikisinde birden aynalanarak çizer.
- **3D modelin üstüne boyama.** 3D önizlemede “Boya” açılınca fırça doğrudan modelin üstünde çalışır.
- **Render ve döner tabla videosu.** 3D önizlemeden saydam arka planlı PNG render ve MP4 / WebM döner tabla videosu alınır.
- **Roblox için dışa aktarma (Ctrl+Shift+R).**
  - İki yüz tek atlasta toplanır (1024 ya da 512 px).
  - SurfaceAppearance haritaları çıkar: ColorMap, MetalnessMap, RoughnessMap, NormalMap.
  - OBJ'nin UV'leri bu atlasa göredir. Roblox'un 20.000 üçgen sınırı için mesh otomatik parçalara bölünür.
  - Boy stud cinsinden ayarlanır. Klasöre Türkçe kurulum notu (`ROBLOX_KURULUM.txt`) yazılır.
- **Otomatik kaydetme ve kurtarma.** Birkaç dakikada bir arka planda yedek alınır. Uygulama düzgün kapanmazsa sonraki açılışta kurtarma önerilir.
- **Otomatik güncelleme.** Kurulu uygulama yeni sürümü GitHub Releases'tan indirir ve “Yeniden başlat ve güncelle” der. Yardım → Güncellemeleri denetle ile elle de denetlenir.
  - Bunun çalışması için repo herkese açık olmalı ve sürüm GitHub Releases'a `latest.yml` ile yüklenmeli: `npm run dist` sonrası `dist/` içindeki kurulum `.exe`'si, `.blockmap` ve `latest.yml` sürüme eklenir. Gizli repoda güncelleyici sürümü göremez.
- **Diller.** Türkçe, English, Русский, Deutsch (Görünüm → Dil ya da açılış ekranı). Seçim hatırlanır.
- **Kısayol özelleştirme.** Yardım → Kısayolları Özelleştir: araç tuşları ve menü kısayolları değiştirilebilir.

### v0.5'te gelenler

- **Aşınma seviyeleri.** Belge çubuğundaki Aşınma kaydırıcısı Fabrikadan Yeni → Savaş Görmüş arasında boyayı önce kenarlardan, sonra yüzeylerden aşındırır; hiçbir pikseli silmez. Dosya → Tüm aşınma seviyelerini dışa aktar… beş seviyeyi ayrı klasörlere yazar.
- **🧵 Dikiş (yumuşak geçiş).** Silahın üst ve alt yüzlerinde sol ve sağ yarı ortada sert bir çizgiyle buluşmaz, yumuşakça birbirine geçer. 3D önizleme, Roblox atlası ve Blender dışa aktarımı aynı geçişi taşır; yan yüzler ve katmanlar değişmez.
- **3D'de 💡 Işık ve kendi arka planın.** Işığın yönü, gücü, rengi, yansımalar ve pozlama; hazır ışıklar. Arka plana kendi PNG / JPG resmin; render ve video onunla çıkabilir.
- **Bake (gölge ve kenar).** Görüntü → Bake… silahın 3D modelinden gölge, iç köşe ve kenar ışığını hesaplayıp iki yüze katman olarak ekler; dokular oyunda düz görünmez.
- **Bıçaklarda keskin kenar.** Silah parçalarına ayır, bıçağın kesici kenarını modelden bulup ayrı bir "Keskin kenar" katmanına koyar; şerit genişliği ayarlanır.
- **Fırçaya malzeme.** Fırçada Krom, Altın, Neon… seçilince darbe o malzemenin katmanına gider.
- **Kazıma.** Katman → Kazıma… bir katmandaki çizimi, yazıyı, deseni ya da resmi yüzeye oyar. Derinlik, kenar yumuşaklığı ve kenar biçimi istenen zaman değişir; pikseller aynı kalır. Oyuğun duvarları 3D önizlemede ışığı yakalar; Roblox, Blender ve Substance dışa aktarımına normal harita olarak girer.
- **Substance Painter İçin Dışa Aktar (.spp)**, desen açısı ve 🎲 rastgele yerleşim, 3D'de "🎮 Oyundaki gibi", açılış ekranında proje kartları.
- **Roblox ışıma** gri bir EmissiveMask olarak yazılır (EmissiveMaskContent).
- **Daha az bellek.** Boş katman, üzerine bir şey boyanana kadar hiç bellek tutmaz. Doldur, Sil, Kontur, Kova, Degrade ve Şekil geri alma için yalnız seçimin ya da parçanın kutusunu saklar. Serbest dönüştürme başlarken katmanın tam kopyalarını almaz.
- **Erişilebilirlik.** Pencereler ekran okuyuculara pencere olarak tanıtılır, Tab tuşu açık pencerenin içinde kalır; klavyeyle gezerken odak halkası görünür; sistemde "hareketi azalt" açıksa geçişler kapanır; dar pencerelerde düzen daralır.
- **Çeviri** ipucu yazılarını, görsel açıklamalarını, seçenek gruplarını ve düğme değerlerini de kapsar; menü adları tek biçimde yazılır ("Yeni katman").
- Tüm değişiklikler: [CHANGELOG.md](CHANGELOG.md).

### v0.4.2'de gelenler

- **Komut arama (Ctrl+K).** Bir komutun adının bir kısmını yaz (bulanıklık, katman, aynala…), ok tuşlarıyla seç, Enter'a bas. Menüdeki her komut kısayoluyla birlikte burada.
- **Son kullanılan renkler.** Boyadığın, doldurduğun ya da çizdiğin renkler renk seçicinin altında görünür. Tıklayınca yeniden seçilir; sağ tık kaldırır.
- **Favori ve son kullanılan silahlar.** Silah kartındaki yıldıza tıkla: silah, açılış ekranının en üstünde Favoriler'de durur. Son açtığın silahlar Son kullanılanlar'da listelenir.
- **Yeniden dışa aktar (Ctrl+Alt+Shift+E).** Dokuları, klasör sormadan, en son dışa aktardığın klasöre yeniden yazar.
- **Sürükleyerek fırça boyutu.** Alt'a basılı tutup sağ tuşla sürükle: sağa/sola boyut, yukarı/aşağı yuvarlak fırçanın sertliği değişir (Photoshop'taki gibi).
- **Şablon paketleri.** Yardım → Şablon paketi ekle… bir şablon klasörünü kullanıcı klasörüne kopyalar. Paketler her güncellemeden sonra yerinde kalır ve açılış ekranında kendi bölümlerinde görünür.

### v0.3.1'de gelenler

- **Bağlı ayna.** Bir yüzü diğerine aynaladığında o yüz canlı ayna olur: kaynak yüzde yaptığın her şey 3D'ye, dışa aktarıma ve kayda kendiliğinden gelir. Aynalanan yüzü kendin düzenlersen bağlantı kopar ve yüz bağımsız olur. Bağlantı projeyle birlikte kaydedilir.
- **Düz çizgi.** Fırça, silgi ve benzer araçlarda Ctrl + sürükle düz çizgi çeker (Shift ile 45° adım). Shift + tık son noktadan düz çizgi çekmeye devam eder.
- **Seçimin içine yerleştirme.** Seçim varken fotoğraf eklersen fotoğraf seçimi kaplar ve seçimden bir katman maskesi alır (Photoshop'taki "İçine Yapıştır").
- **Sihirli değnek.** Varsayılan olarak tüm katmanlara bakar. Aktif katman tıklanan yerde boşsa kendiliğinden tüm katmanlara bakar.
- **3D renkleri.** 3D önizleme rengi soldurmayan "Neutral" ton eşlemesine geçti; doygun renkler artık soluk görünmez.
- **CB Models 2026.** 33 silah ve 7 bıçak ayrı bir bölümde. Roblox görünüm modellerinden `tools/roblox-viewmodels.mjs` ile üretilir (bıçaklar otomatik hizalanır). Bu modeller başka bir oyuna ait olduğu için repoya konmaz (`.gitignore`); uygulama klasörü olmayan şablonları listelemez.
- **CS:GO 2013.** 31 silah ve 7 bıçağın 2013'teki modelleri, kendi başlığı altında (USP-S ve M4A1-S susturucularıyla). `tools/cs13-models.mjs` ve `tools/make-templates.mjs` ile üretilir. Yayın hakkı belli olmadığı için repoya ve herkese açık derlemeye konmaz (`assets/guns/cs13_*`).
- **Dil.** İlk açılışta arayüz İngilizce. Metin ayıklayıcı artık JavaScript'i ayrıştırarak çalışıyor (acorn), kaçan metin kalmıyor.
- **Döner tabla videosu.** Donanım kodlayıcı boş video döndürürse WebM ile kendiliğinden yeniden dener.
- **Yeni logo.**
- **Odaklı test.** `electron . --selftest=<ad>` yalnızca `app/renderer/js/<ad>.js` dosyasındaki `run(S)` testini çalıştırır.

Çeviri metinleri `app/renderer/i18n/` altında. Arayüze yeni metin eklenince `node tools/i18n-extract.mjs` metin listesini (`source.json`) yeniler; eksik çeviriler `en/ru/de.json` dosyalarına eklenir.

## Hafif mod

Hafif mod, zayıf bilgisayarlar içindir: az RAM, dahili ekran kartı ya da hiç ekran kartı olmayan makineler.

**Ne yapar?**
- Silah belgeleri yarım çözünürlükte çalışır. Bellek ve işlem yükü belirgin biçimde azalır.
- Dışa aktarılan dokular yine şablonun tam boyutunda yazılır.
- Geri alma geçmişi daha az adım ve daha az bellek tutar.
- Tuval görünümü daha az ara kopya saklar.
- 3D önizleme daha küçük dokularla çalışır.
- Normal resimler (Dosya → Yeni Boş Resim) istenen ölçüde kalır; en büyük ölçü 4096 px olur.

**Ne zaman kendiliğinden açılır?**
- Bilgisayarda 8 GB'tan az RAM varsa.
- Ekran kartı dahiliyse (Intel HD / UHD / Iris / Xe, AMD Radeon Graphics / Vega işlemci grafikleri).
- Ekran kartı hiç yoksa ya da yazılım ile çizim yapılıyorsa.
- Ekran kartının doku sınırı küçükse.
- 8 GB olarak satılan bilgisayarlar 8 GB sayılır; Windows'un biraz daha az göstermesi sonucu değiştirmez.
- Hafif mod ilk kez kendiliğinden açıldığında uygulama bunu nedeniyle birlikte bir kez söyler.

**Nasıl değiştirilir?**
- Görünüm → Performans menüsünden ya da durum çubuğundaki "Hafif mod" / "Normal mod" yazısına tıklayarak.
- Görünüm → Performans → Performans bilgisi… bu bilgisayarın RAM'ini, işlemci çekirdeklerini ve ekran kartını gösterir.
- Üç seçenek var: Otomatik (bilgisayara göre), Normal, Hafif. Seçim hatırlanır.
- Açık bir silah belgesi varsa uygulama onu yeni moda çevirmeyi önerir. Çevirince geri alma geçmişi temizlenir.
- Çevirmezsen açık belge olduğu gibi kalır; yalnızca yeni açılan belgeler yeni modda çalışır.

**Bir modda kaydedilen proje öbür modda açılınca:**
- `.kskin` dosyası hangi çözünürlükte kaydedildiğini bilir.
- Normal modda kaydedilen proje Hafif modda yarım çözünürlüğe küçültülerek açılır.
- Bu belgeyi aynı dosyanın üstüne kaydetmek istersen uygulama önce sorar; çünkü dosyadaki ayrıntı kalıcı olarak azalır.
- Önerilen yol: Farklı Kaydet ile yeni bir adla kaydetmek.
- Hafif modda kaydedilen proje Normal modda tam boyuta büyütülerek açılır.
- Büyütmek ayrıntı eklemez; bundan sonra boyananlar tam çözünürlükte olur.
- Katmanlar, metinler ve kılavuzlar yeni ölçüye birlikte taşınır.
- Otomatik yedekten kurtarılan çalışma da aynı kurallarla açılır.

**Ölçümler** (`npm run perf -- --repeat=3`, 11 Aralık 2026, sürüm 0.4.1)

Tek bir dizüstünde ölçüldü: 12 iş parçacıklı Intel işlemci, 16 GB RAM, 144 Hz ekran. Aynı makine üç ayrı biçimde çalıştırıldı: RTX 4050 ile, dahili Intel UHD ile ve ekran kartı tamamen kapalı.
Sahne: 5 katmanlı bir AK-47 skini (şablon 5120 × 1530 px). Her ayar üç kez koşturuldu; tablo ortancayı gösterir.

| Ayar | Boyama | Gezinme | Yakınlaştırma | Geri alma | Dışa aktarma | 3D güncelleme | Bellek |
|---|---|---|---|---|---|---|---|
| RTX 4050, Normal | 143 fps | 144 fps | 143 fps | 3 ms | 0,8 sn | 6 ms | 1858 MB |
| RTX 4050, Hafif | 143 fps | 143 fps | 143 fps | 7 ms | 0,9 sn | 7 ms | 1077 MB |
| Intel UHD, Normal | 103 fps | 143 fps | 142 fps | 7 ms | 1,9 sn | 7 ms | 1694 MB |
| Intel UHD, Hafif | 136 fps | 143 fps | 138 fps | 5 ms | 1,7 sn | 5 ms | 986 MB |
| Ekran kartı yok, Normal | 82 fps | 136 fps | 89 fps | 543 ms | 2,1 sn | 180 ms | 1324 MB |
| Ekran kartı yok, Hafif | 65 fps | 127 fps | 88 fps | 128 ms | 4,1 sn | 49 ms | 620 MB |

- 143 fps bu ekranın üst sınırıdır; RTX satırları sınıra dayanmıştır.
- Bellek, uygulamanın bütün süreçlerinin özel belleğinin toplamıdır (boyadıktan sonra).
- Hafif mod belleği her ayarda yaklaşık yüzde 40 ile 50 azaltır.
- Dahili ekran kartında boyama yaklaşık üçte bir hızlanır.
- Ekran kartı yokken Hafif mod boyamayı hızlandırmaz (Normal mod zaten küçültülmüş kopyalardan çizer); kazancı bellek, dört kat hızlı geri alma ve dört kat hızlı 3D güncellemedir. Dışa aktarma uzar (2,1 sn yerine 4,1 sn), çünkü her katman tam boyuta büyütülür.
- 0.4.0'a göre zayıf donanımda hız arttı (aynı test, aynı makine): ekran kartı yokken boyama 54 → 82 fps (Normal) ve 45 → 65 fps (Hafif), gezinme 76 → 136 fps; dahili Intel'de boyama 85 → 103 fps (Normal) ve 116 → 136 fps (Hafif).
- Başka donanımda sayılar farklı çıkar; kendi makinende `npm run perf` ile ölçebilirsin.

**Bellek ölçümleri** (`npm run mem`, 11 Aralık 2026; 0.4.0 → 0.4.1)

Aynı dizüstünde, aynı testle iki sürüm ölçüldü (0.4.0 için `--app=` ile o sürümün kaynak kopyası).
Sahne ağır bir belgedir: AK-47, iki yüz de dolu, yüz başına 10 katman (3'ü maskeli), bir seçim ve 25 geri alma adımı.
Sayılar uygulamanın bütün süreçlerinin ayrılmış belleğidir (MB). Her ayar bir kez koşturuldu; iki ayrı koşu arasında birkaç on MB oynar.

| Ayar | Boşta | Dışa aktarma tepesi | Dönüştürme tepesi | Kaydetme tepesi | Proje açma tepesi |
|---|---|---|---|---|---|
| Hafif, ekran kartı yok | 1120 → 836 | 1462 → 946 | 1286 → 988 | 1264 → 938 | 1480 → 1113 |
| Hafif, Intel UHD | 1439 → 1137 | 2117 → 1645 | 1633 → 1399 | 1645 → 1363 | 2160 → 1564 |
| Hafif, RTX 4050 | 1543 → 1207 | 2405 → 2016 | 2401 → 1476 | 1847 → 1401 | 2190 → 1737 |
| Normal, RTX 4050 | 3523 → 2498 | 4292 → 3438 | 4188 → 2958 | 4284 → 2919 | 5368 → 4530 |

- "Boşta": 25 adımdan sonra, uygulama bir süre beklerken. Ana ekranın kendisi yaklaşık 220 ile 350 MB tutar.
- Kazanç nereden geliyor: geri alma adımı başına tek kopya, küçülen şablon verisi, kaldırılan maske önbelleği, iş bitince ve boştayken bırakılan geçici tuvaller, haritaları tek tek üreten dışa aktarma.
- Bedeli: dışa aktarma zayıf donanımda uzar, çünkü haritalar art arda üretilir. Bu belgede ekran kartı yokken yaklaşık 6,5 sn yerine 10 sn, dahili Intel'de 2,5 sn yerine 3,5 sn sürdü; RTX'te fark yok.
- Dışa aktarılan dokular değişmedi: `npm run gold` 0.4.0 ile bit bit aynı sonucu verir.
- 0.5'te boş katmanlar tuval tutmuyor ve geri alma adımları seçimin kutusuyla sınırlı (bellek planının 9. ve 6. adımları). Sonraki adım `docs/memory-plan.md` dosyasındadır: görünmeyen yüzü 8 GB altı bilgisayarlarda sıkıştırılmış saklamak.
- 0.4.1 → 0.5.0 (`npm run mem`, 14 Aralık 2026, özel bellek MB, her ayar bir kez): Hafif, ekran kartı yok: boşta 836 → 657, dışa aktarma tepesi 946 → 918, dönüştürme tepesi 988 → 860, kaydetme tepesi 938 → 785, açma tepesi 1113 → 939. Hafif, Intel UHD: boşta 1137 → 815, dışa aktarma tepesi 1645 → 1452, dönüştürme tepesi 1399 → 969, kaydetme tepesi 1363 → 922, açma tepesi 1564 → 1473. Yukarıdaki hız tablosu hâlâ 0.4.1 ölçümüdür: 0.5.0 bir önceki commit ile aynı hızda boyar ve dışa aktarır (aynı test tek başına, ekran kartı yok, Normal: boyama 51 fps, dışa aktarma 7.7 s).

### Geliştiriciler için: test bayrakları

Bayraklar `npm start --` ya da `npx electron .` arkasına yazılır (örneğin `npm start -- --lowend`).

| Bayrak | Ne yapar |
|---|---|
| `--lowend` | Ekran kartı olmadan Hafif mod: en kötü durum. |
| `--nogpu` | Ekran kartını kapatır; her şey işlemcide çizilir. Mod kayıtlı ayara göre seçilir (Otomatik ise Hafif). |
| `--igpu` | Dizüstünde uygulamayı dahili ekran kartında çalıştırır. |
| `--perf=normal`, `--perf=hafif` | Modu zorlar. Kayıtlı ayarı değiştirmez. |
| `--selftest=perftest` | Yalnızca performans testini (`app/renderer/js/perftest.js`) çalıştırır. |
| `--userdata=DIR` | Ayarlar, yedekler ve (kurulu sürümde) test çıktıları için başka bir profil klasörü kullanır (birden çok test yan yana). |

- `npm run perf` performans testini altı ayarda sırayla çalıştırır (GPU / dahili GPU / GPU'suz, her biri Normal ve Hafif) ve sonuçları tablo olarak yazar; ham sonuçlar `selftest/perf.json` dosyasına gider. Yalnızca bazılarını çalıştırmak için: `npm run perf -- --only=gpu-normal,nogpu-hafif`. `--repeat=3` her ayarı üç kez çalıştırıp ortancayı gösterir.
- `npm run mem` bellek testini (`app/renderer/js/memtest.js`) beş ayarda çalıştırır: sabit bir belge kurar, sonra açılış, boyama, boşta bekleme, dışa aktarma, dönüştürme, kaydetme ve yeniden açma noktalarında belleği ölçer. Ham sonuçlar `selftest/mem.json` dosyasına gider. `--app=KLASÖR` eski bir sürümün kaynak klasörünü aynı testle ölçer (önce / sonra karşılaştırması için).
- `npm run gold -- --save=DOSYA` sabit bir belgenin bütün çıktılarının (birleştirilmiş doku, malzeme haritaları, kaydedip açılan katmanlar) özetini kaydeder; `npm run gold -- --against=DOSYA` şimdiki kodla karşılaştırır. Bellek ya da hız için yapılan bir değişikliğin pikselleri değiştirmediğini böyle kanıtlarız. `--perf=hafif` Hafif modda çalıştırır.
- `npm run fuzz` rastgele işlem testini (`app/renderer/js/fuzztest.js`) çalıştırır: sabit tohumlarla rastgele boyama, seçim, katman, maske, dönüştürme ve geri al / yinele adımları yapar; her adımdan sonra belgenin özetini beklenenle karşılaştırır ve hiçbir tuvalin bırakılmış olmadığını denetler. Hata olursa tohum ve adım numarasıyla yeniden üretilebilir. `npm run fuzz -- --perf=hafif` ya da `-- --lowend` ile öbür ayarlarda da çalışır.
- Bayraklar birleştirilebilir: `--lowend --perf=normal` ekran kartı olmadan Normal modu dener.
- Self test (`npm test`) Normal modda koşar; `--perf=hafif` eklenirse Hafif modda koşar.

## İndirme

Kullanmak için GitHub'daki [Releases](https://github.com/masyourtdiscord-tech/Iris/releases) sayfasından `Iris-Setup-<sürüm>.exe` dosyasını indirip kur. Kurulum gerektirmeyen `Iris-<sürüm>-Portable.exe` de var. Kurulu uygulama yeni sürümleri kendisi indirir.

Kaynaktan çalıştırmak için Node.js 20 veya üstü gerekir. Electron ilk `npm start` ya da `npm test` sırasında kendini indirir:

```powershell
git clone https://github.com/masyourtdiscord-tech/Iris.git
cd Iris
npm install
npm start
```

### Yeni sürüm yayınlama

1. `package.json` içindeki `version` değerini artır (örneğin 0.3.0 → 0.3.1) ve `npm test` çalıştır.
2. `npm run dist` komutunu çalıştır.
3. GitHub'da Releases → Draft a new release sayfasını aç. Etiket `v<sürüm>` olsun (örneğin `v0.3.1`).
4. `dist/` içindeki üç dosyayı sürüme ekle: `Iris-Setup-<sürüm>.exe`, `Iris-Setup-<sürüm>.exe.blockmap` ve `latest.yml`. İstersen taşınabilir `Iris-<sürüm>-Portable.exe` dosyasını da ekle.
5. Yayınla. Kurulu uygulamalar açılışta yeni sürümü bulur, indirir ve "Yeniden başlat ve güncelle" der.

Not: Otomatik güncellemenin çalışması için repo herkese açık olmalı. Gizli repoda uygulama sürümleri göremez.

## Çalıştırma

```powershell
npm install
npm start
```

## Test

```powershell
npm test
```

`npm test` önce kaynak denetimini çalıştırır (her betik ayrıştırılır; satırın devamını yutan yorumlar yakalanır), sonra uygulamayı açıp self testi koşturur. Self test kendi profilini kullanır, senin ayarlarına ve yedeğine dokunmaz. Zayıf bilgisayar için: `npm test -- --lowend`.

Çeviriler için `npm run check-i18n`: `source.json` koddaki metinlerle, `en.json`, `de.json` ve `ru.json` da `source.json` ile birebir olmalı (eksik, eskimiş, boş ya da yer tutucusu farklı anahtar kalmaz). CI her gönderimde bunu da çalıştırır. Yayın öncesi sıra: `npm test`, `npm run check-assets`, `npm run check-i18n`, `npm run mem`, `npm run perf`, sonra `npm run dist`.

Test, uygulamayı gerçek araçlarla sürer:
- kova, parça seçimi, fırça, silgi, parmak;
- metin, kırpma maskesi, fotoğraf + dönüştürme;
- geri al / yinele, aynalama, 3D önizleme;
- dışa aktarma, kaydedip yeniden açma;
- `.abr` okuma;
- gruplar, maskeler, ayarlama katmanları, perspektif / çarpıtma, kalem ve yol üzerinde metin;
- cetvel, kılavuz, ızgara yapışması, tuval döndürme, simetri;
- 3D üstüne boyama, render, döner tabla videosu, Roblox dışa aktarma;
- otomatik yedek ve kurtarma, özel kısayollar, dört dil;
- hız ölçümü (boyama, imleç, yakınlaştırma fps).

Ekran görüntüleri `selftest/` klasörüne yazılır.

## Kurulum dosyası

```powershell
npm run dist
```

`dist/` altına kurulum (`Iris-Setup-<sürüm>.exe`, NSIS) ve taşınabilir `Iris-<sürüm>-Portable.exe` çıkar.

- Derlemeden önce kaynak denetimi (`tools/check-src.mjs`) ve şablon denetimi (`tools/check-assets.mjs`) kendiliğinden çalışır; biri hata verirse derleme durur.
- `npm run dist` **yayınlanabilir** sürümü derler: CB Models 2026 şablonları (`assets/guns/cb_*`) içinde yoktur. GitHub Releases'a yalnızca bu yüklenir.
- `npm run dist:full` **özel** sürümü derler: bu makinedeki CB şablonları da içindedir. Dosya adları `-Full` ile biter ve `dist-full/` altına çıkar. İlk açılışta CB şablonlarını kullanıcının şablon paketlerine kopyalar; böylece genel sürüme güncellenir ve şablonları kaybetmez. Bu sürüm yayınlanmaz; o modeller başka bir oyuna aittir.
- Uygulama açıkken derlemek için başka bir klasör seç: `node tools/dist.mjs --out=dist-yeni`.
- Şablonları elle denetlemek için: `node tools/check-assets.mjs`. Yeni klonlanmış repoda CB şablonları "kurulu değil" olarak sayılır; bu hata değildir.

 Kurulum sihirbazının görselleri `build/` klasöründe. Ayarlar, fırçalar ve yedekler `%APPDATA%\Iris Skin Studio` klasöründe durur; eski `Kontra Skin Studio` klasörü ilk açılışta oraya kopyalanır. Self testler kullanıcının ayarlarına ve otomatik yedeğine dokunmamak için ayrı bir profil kullanır: `%APPDATA%\Iris Skin Studio-selftest` (`--userdata=DIR` ile başka bir klasör seçilebilir). Uygulama zaten açıkken ikinci kez başlatılırsa (örneğin bir `.kskin` dosyasına çift tıklanınca) yeni pencere açılmaz; dosya açık olan pencerede açılır.

## Şablonlar

`assets/guns/<silah>/` altında şu dosyalar var:
- `meta.json`: doku boyutu ve projeksiyon penceresi;
- `id_L/R.png`: parça haritası;
- `lines_L/R.png`, `shade_L/R.png`, `thumb.png`;
- `model.bin.gz`: 3D önizleme modeli.

Valve'ın CS2 silah OBJ'lerinden yeniden üretmek için:

```powershell
node tools/make-templates.mjs "C:\yol\weapon_obj_klasoru"
```

**Eşleme kuralı** (Kontra Blender kitleriyle aynı):
- OBJ'de X yan, Y yukarı, Z namlu yönüdür.
- Doku x'i z'den gelir: namlu ucu sol sayfada soldadır.
- Doku y'si y'den gelir.
- **SOL** sayfa silahın +X yüzüdür. **SAĞ** sayfa −X yüzüdür ve sağdan görüldüğü gibi çizilir (namlu sağda).

AK-47, AWP ve M4A1-S, mevcut kitlerle uyumlu kalsın diye kitlerdeki pencereleri birebir kullanır.

Bıçaklar cs2_bicaklar.blend dosyasından gelir. Blender betiği her bıçağı pozlanmış, ortalanmış ve inç ölçeğinde OBJ olarak çıkarır. Bıçaklar Z ekseni etrafında 180° döndürülür; böylece sırt yukarıda, uç da namlu gibi +Z yönünde olur:

```powershell
& "C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" -b "C:\yol\cs2_bicaklar.blend" --python tools/knives-from-blend.py -- "C:\yol\obj_inch"
node tools/make-templates.mjs "C:\yol\obj_inch"
```

Betik OBJ'leri `--` sonrasında verilen klasöre yazar; klasör verilmezse .blend dosyasının yanındaki `obj_inch` klasörünü kullanır. `index.json` birleştirilerek güncellenir; bu yüzden silahlar ve bıçaklar ayrı ayrı üretilebilir.

## Teşekkürler

Logo için **sapphirey**'e özel teşekkürler.

## Telif

Silah ve bıçak şablonları (`assets/guns`) Valve'ın Counter-Strike 2 modellerinden üretildi. Bu modellerin hakları Valve Corporation'a aittir. Iris bir Valve ürünü değildir ve Valve ile bir bağlantısı yoktur. Hak sahibi isterse bu dosyalar repodan kaldırılır.
