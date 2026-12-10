# Değişiklikler

Her sürümde gelenler. En yeni sürüm en üstte.
Kaynak: README ve git geçmişi (`main` ve ayrıntılı geçmiş için `yerel-gecmis` dalı).

## 0.4.0 (2026-12-11)

Zayıf bilgisayar sürümü: Hafif mod, hız ve bellek iyileştirmeleri, sağlamlaştırma.

### Hafif mod (zayıf bilgisayarlar için)

- **Görünüm → Performans** menüsü: Otomatik (bilgisayara göre), Normal (tam çözünürlük), Hafif (yarım çözünürlük).
- Aynı menüde **Performans Bilgisi** penceresi: şu anki modu gösterir, mod buradan da değişir.
- Hafif modda silah belgeleri şablonun yarım çözünürlüğünde çalışır. Bellek ve işlem yükü azalır.
- Dışa aktarılan dokular yine tam boyutta yazılır: yarım boyutlu belge katman katman büyütülür.
- Hafif modda geri alma geçmişi daha az adım ve bellek tutar.
- 3D önizleme daha küçük dokular ve daha düşük piksel oranı kullanır.
- Tuval görünümü daha az ara kopya saklar (küçültülmüş kopyalar ve katman stili önbelleği).
- Hafif modda yeni boş resim en fazla 4096 px olur (Normal modda 8192 px).
- **Otomatik algılama.** Az RAM, dahili ya da yazılım GPU, küçük doku sınırı varsa Hafif mod kendiliğinden açılır.
- Uygulama Hafif modu kendisi seçtiğinde bunu bir kez, nedeniyle birlikte söyler.
- Durum çubuğunda "Hafif mod" / "Normal mod" etiketi var. Tıklayınca mod değiştirilir.
- Mod değişince açık belgeyi yeni çözünürlüğe çevirmeyi sorar. Çevirirsen geri alma geçmişi temizlenir.
- Tam çözünürlükte kaydedilmiş proje Hafif modda yarım çözünürlükte açılır. Dosyadaki ayrıntı sessizce ezilmez: Farklı Kaydet önerilir.
- Hafif modda kaydedilmiş proje Normal modda tam boyuta büyütülerek açılır.
- Çözünürlük değişince metinler, kılavuzlar ve katman stili ölçüleri de ölçeklenir.
- GPU'su olmayan bilgisayarda 3D önizleme yazılım WebGL ile yine açılır.
- Zayıf bilgisayarı denemek için başlatma bayrakları: `--lowend`, `--nogpu`, `--igpu`, `--perf=normal|hafif`.

### Ölçümler

Tek bir dizüstünde, üç ayrı biçimde çalıştırılarak ölçüldü (5 katmanlı AK-47 skini, her ayar üç kez, ortanca). Tam tablo README'de.

- Bellek: Normal 1830 MB → Hafif 1118 MB (RTX 4050); ekran kartı yokken 1441 MB → 696 MB.
- Dahili Intel UHD'de boyama: Normal 85 fps → Hafif 116 fps.
- Ekran kartı yokken geri alma 749 ms → 186 ms, 3D güncelleme 215 ms → 49 ms.
- `npm run perf` aynı ölçümü altı ayarda yeniden yapar.

### Hız

- Stilli katmanlar (gölge, kontur, desen kaplaması) her karede yeniden hesaplanmaz; önbellekten çizilir. Ekran kartı olmayan bilgisayarda kare süresi 143 ms'den 4 ms'ye indi.
- Uzaklaştırılmış görünümde tuval küçültülmüş kopyalardan çizilir.
- Cetvel ve ızgara açıkken imleç hareketi hızlandı.
- Malzeme haritaları dışa aktarılırken kaplama bir kez hesaplanır (önceden üç kez).

### Sağlamlaştırma

- Proje dosyası önce geçici dosyaya yazılır, sonra yerine konur: yazma yarıda kesilirse eski dosya bozulmaz.
- Uygulama açıkken `.kskin` dosyasına çift tıklanınca dosya açık olan pencerede açılır.
- Çizim penceresi çökerse uygulama bunu söyler ve yeniden yüklemeyi önerir.
- 3D önizleme açılamazsa (WebGL yoksa ya da bağlam kaybolursa) uygulama 2D olarak çalışmaya devam eder.
- Kurulu olmayan bir şablonla kaydedilmiş proje açılırken anlaşılır bir ileti gösterilir.
- Döner tabla videosu dahili ekran kartında boş çıkmaz: kayıt, kodlayıcının ilk verisini bekler; gerekirse öbür biçime geçer.
- Kaydedilen fırça uçları yeniden kaydedildikçe bozulmaz.
- Desen yüzdesi her iki modda aynı görünür (yüzde, tam boyutlu dokuya göredir).

### Derleme ve denetim

- `npm run dist` yayınlanabilir sürümü derler. **CB Models 2026 şablonları artık kurulum dosyasında yok**: o modeller başka bir oyuna ait.
- `npm run dist:full` yalnızca kendi bilgisayarında kullanmak için CB şablonlu özel sürümü derler (`-Tam` adlı dosyalar, kendini güncellemez).
- `tools/check-assets.mjs`: her şablonun dosyalarını, ölçülerini ve 3D modelini denetler. Derlemeden önce kendiliğinden çalışır.
- `.github/workflows/ci.yml`: her gönderimde kaynak denetimi, şablon denetimi ve sözdizimi denetimi (uygulamayı başlatmaz).
- `npm run gold` (`tools/gold-run.mjs` + `goldtest.js`): sabit bir belgenin bütün çıktılarının özetini alır; iki sürümün aynı pikselleri ürettiğini kanıtlamak için.
- Self test, CB şablonları kurulu değilse o denetimi atlar (GitHub'dan indirilen kaynakta da geçer).
- Kurulum dosyası küçüldü: yalnızca dört dilin Chromium dil dosyaları paketlenir.
- Self test kendi profilini kullanır; kullanıcının ayarlarına ve otomatik yedeğine dokunmaz.

### Bağlı ayna

- Bağlantı Hafif / Normal arasında çevrilen projelerde ve kurtarılan yedeklerde korunur.

### Ctrl + sürükle ile düz çizgi

- Esc yarım kalan düz çizgiyi iptal eder.
- Araç değişince ya da fare bırakılmadan kaybolunca yarım kalan çizgi bir sonraki çizimi bozmaz.
- Klonlama damgasında önce Alt + tık ile kaynak noktası seçmen istenir.
- Shift + tık ile devam eden çizgi yalnızca aynı belgede ve aynı yüzde son noktadan başlar.

### Seçimin içine fotoğraf yerleştirme

- 0.3.1'de geldi (aşağıda). Kodda bu sürümden sonra değişiklik yok.

### Düzeltmeler

- Çokgen kementte ilk tık artık yalnızca ilk köşedir; iki tıkla üçgen kapanmaz.
- Sihirli değnek belgenin dışında tıklanınca bir şey yapmaz.
- Katman maskesi düzenlenirken şekil aracı maskeye çizer, katmanın piksellerine değil.
- Kırpma tabanı gizli katmana kırpılan katmanlar da çizilmez.
- Otomatik yedek alınırken yapılan fırça darbesi kaydedilmiş sayılmaz.
- Geri alma sınırı küçülünce yineleme adımları bozulmaz.
- Kullanıcının kendi fırça ve desen adları çevrilmez.
- `tools/check-src.mjs`: testten önce kaynak denetimi. Her betik ayrıştırılır; satır ortasında kodu gizleyen yorumlar yakalanır.

## 0.3.1 (2026-12-10)

- **Bağlı ayna.** Aynalanan yüz canlı ayna olarak kalır.
  - Kaynak yüzde yaptığın her şey 3D'ye, dışa aktarıma ve kayda kendiliğinden gelir.
  - Aynalanan yüzü kendin düzenlersen bağlantı kopar.
  - Bağlantı projeyle birlikte kaydedilir.
- **Düz çizgi.** Fırça, silgi ve benzer araçlarda Ctrl + sürükle düz çizgi çeker (Shift ile 45° adım).
  Shift + tık son noktadan düz çizgiye devam eder.
- **Seçimin içine yerleştirme.** Seçim varken eklenen fotoğraf seçimi kaplar ve seçimden bir katman maskesi alır (Photoshop'taki "İçine Yapıştır").
- **Sihirli değnek.** Varsayılan olarak tüm katmanlara bakar.
  Aktif katman tıklanan yerde boşsa kendiliğinden tüm katmanlara bakar. Önceden boş katmanda bütün belgeyi seçiyordu.
- **3D renkleri.** 3D önizleme "Neutral" ton eşlemesine geçti. Doygun renkler artık soluk görünmez.
- **Katman opaklık kaydırıcısı** her panel genişliğinde görünür.
- **CB Models 2026.** 33 silah ve 7 bıçak ayrı bir bölümde.
  - Roblox görünüm modellerinden `tools/roblox-viewmodels.mjs` ile üretilir; bıçaklar otomatik hizalanır.
  - Bu modeller başka bir oyuna ait. Repoya konmaz (`.gitignore`).
- **Dil.** İlk açılışta arayüz İngilizce.
  Metin ayıklayıcı artık JavaScript'i ayrıştırarak çalışıyor (acorn). Kaçan 27 metin çevrildi.
- **Döner tabla videosu.** Video boş çıkarsa WebM ile kendiliğinden yeniden dener.
- **Kurulum dosyası adları tireli:** `Iris-Setup-<sürüm>.exe`, `Iris-<sürüm>-Tasinabilir.exe`. GitHub sürüm yüklemesi ve güncelleyici için.
- **Yeni logo.**
- **Odaklı test.** `electron . --selftest=<ad>` yalnızca `app/renderer/js/<ad>.js` dosyasındaki testi çalıştırır.

## 0.3.0 (2026-12-10)

- **Uygulamanın adı Iris.** Pencere başlığı, logo, açılış ekranı.
  - Kurulum sihirbazında logolu yan görsel ve üst bant (`build/`).
  - Ayarlar `%APPDATA%\Iris Skin Studio` klasörüne taşındı. Eski `Kontra Skin Studio` klasörü ilk açılışta kopyalanır.
  - `.kskin` proje biçimi aynı kaldı.
- **22 CS2 bıçağının şablonu.** Sol ve sağ yüz, parça haritası, 3D model.
  - Açılış ekranında ayrı grup, bıçak parça adları (Ağız, Sap, Siper, Vida / pim).
  - Tek parçalı bıçaklarda sap kesme noktası. Roblox boyu 1,3 stud.
  - `index.json` artık birleştirilerek yazılır: silahlar ve bıçaklar ayrı üretilebilir.
- **Katman grupları.** İç içe gruplar, açılır / kapanır klasör, sürükleyip gruba sokma.
  Ctrl + tık çoklu seçim, Ctrl+G / Ctrl+Shift+G.
- **Katman maskeleri.** Siyah gizler, beyaz gösterir. `\` maskeyi düzenler.
  Seçimden maske, ters çevir, aç / kapa, uygula, sil.
- **Ayarlama katmanları.** Altındaki her şeyi bozmadan değiştirir. Ayarları sonradan da değişir.
  Ton / doygunluk, düzeyler, parlaklık / kontrast, renk dengesi, renk tonu, siyah beyaz, negatif, posterleştir, eşik.
- **Dönüştürme.** Serbest dönüştürmeye perspektif ve çarpıtma (4×4 ızgara, hazır biçimler) eklendi.
- **Kalem aracı (P).** Bezier yollar. Kontur, doldur, seçime çevir, şekil katmanı, yol üzerinde metin.
- **Degrade düzenleyici.** Renk ve opaklık durakları, hazır ve kendi degradelerin.
- **Görünüm.**
  - Tuval döndürme (R; Shift ile 15° adım).
  - Cetveller (Ctrl+R), cetvelden sürüklenen kılavuzlar, ızgara (Ctrl+').
  - Kılavuza, ızgaraya, kenara ve merkeze yapışma.
  - Parmak aracı R kısayolunu döndürmeye bıraktı.
- **Canlı simetri.** Fırça aynı yüzde, diğer yüzde ya da ikisinde birden aynalanarak çizer. Tek geri al adımı.
- **3D modelin üstüne boyama.** 3D önizlemede "Boya" açılınca fırça doğrudan modelin üstünde çalışır.
- **Render ve döner tabla videosu.** Saydam arka planlı PNG render. MP4 ya da WebM döner tabla videosu.
- **Roblox için dışa aktarma (Ctrl+Shift+R).**
  - İki yüz tek atlasta (1024 ya da 512 px).
  - SurfaceAppearance haritaları: ColorMap, MetalnessMap, RoughnessMap, NormalMap.
  - OBJ'nin UV'leri atlasa göre. Roblox'un 20.000 üçgen sınırı için mesh parçalara bölünür.
  - Boy stud cinsinden. Klasöre Türkçe `ROBLOX_KURULUM.txt` yazılır.
- **Otomatik kaydetme ve kurtarma.** 3 dakikada bir arka planda yedek.
  Uygulama düzgün kapanmazsa sonraki açılışta kurtarma önerilir. Kaydetme de hızlandı.
- **Otomatik güncelleme.** Yeni sürüm GitHub Releases'tan iner; "Yeniden başlat ve güncelle" der.
  Yardım → Güncellemeleri Denetle ile elle de denetlenir.
- **Diller.** Türkçe, English, Русский, Deutsch. Menüler ve dosya pencereleri de çevrilir. Seçim hatırlanır.
- **Kısayol özelleştirme.** Yardım → Kısayolları Özelleştir.

## 0.2.0 (2026-12-10)

- **Tema.** Orta gri (Photoshop klasik, varsayılan), koyu ya da açık. Silah dışı griyle soluklaşır.
- **Katman stili.** Photoshop'taki gibi efekt listesi.
  - Eğim ve kabartma, kontur (dışarıda / içeride / ortada).
  - İç gölge, iç parıltı.
  - Renk, degrade ve desen kaplama.
  - Dış parıltı, gölge.
  - Hazır stiller: altın, krom, neon, gravür, çıkartma.
- **Fırça efektleri.** Karışım modu, renk dinamiği, doku.
- **Yeni filtreler.** Hareket bulanıklığı, dalga, glitch, kenar bul, posterleştir, eşik.
  Skin için kenar aşınması ve kir / eskitme.
- **Silah parçalarına ayırma (Ctrl+Shift+K).** Bir katmanı dipçik, gövde, namlu, şarjör, kabza… katmanlarına böler.
  Gövdeyle tek parça olan dipçik ayarlanabilir kesme noktasıyla ayrılır.
- **Seçimi Yeni Katmana Kes (Ctrl+Shift+J).**
- **Normal resim.** Yeni Boş Resim (istenen ölçü, en fazla 8192 px), resim açma.
  Görüntü Boyutu, Tuval Boyutu. PNG, JPG ya da WebP kaydetme.

## 0.1.0 (2026-12-10)

İlk sürüm. Adı o zaman Kontra Skin Studio'ydu.

- **35 CS2 silahının şablonu.** Sol ve sağ yüz; parça haritası, şablon çizgileri, gölge.
- **Katmanlar.** Karışım modları, kırpma maskesi, katman stili ve malzeme.
- **Fırça motoru.** PNG ve Photoshop `.abr` fırçaları, seçimden fırça.
- **Desenler, seçim araçları ve parça seçimi, serbest dönüştürme.**
- **Ayarlamalar ve filtreler.**
- **Canlı 3D önizleme.**
- **Blender'a hazır doku dışa aktarımı.**
- **`.kskin` proje dosyası.**
- **Kendi kendini test eden mod ve Windows kurulum paketi.**
- **Hız.**
  - Katman bileşimi önbellekte. Fırça imleci ve seçim çizgisi ayrı üst tuvalde.
  - Geçmiş GPU'dan geri okumadan çalışır.
  - Aynı testte boyama 4 fps'ten 142 fps'e çıktı (monitör sınırı).
  - 3D yalnızca değişen yüz için ve boyama durunca güncellenir.
- **Boş yüzü aynalama sorusu.** Diğer yüze geçerken, 3D açarken ve dışa aktarırken boş yüzü aynalamayı sorar.
