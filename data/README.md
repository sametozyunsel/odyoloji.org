# odyoloji.org — Node.js dağıtımı

Bu paket, mevcut ana sayfanın HTML/CSS içeriğini ve temasını korur. Ziyaret sayacı ve yönetim paneli Node.js sunucusu tarafından çalıştırılır.

## Gereksinimler

- Node.js 18 veya üstü
- Sunucuya `npm install` çalıştırma ve uygulamayı sürekli çalışır halde tutma desteği
- Alan adının bu Node.js uygulamasına yönlendirilmesi

## Kurulum

1. ZIP içeriğini sunucuya çıkarın.
2. Uygulama klasöründe `npm install --omit=dev` çalıştırın.
3. Hosting panelinizde başlangıç dosyasını `server.js`, başlatma komutunu `npm start` olarak ayarlayın. Sağlayıcı `PORT` değişkeni veriyorsa uygulama onu kullanır; aksi halde 3000 portunu dinler.
4. `public/` klasörü web kökü olarak ayrıca yayımlanmamalı; tüm istekleri Node uygulamasına yönlendirin. Böylece `/wordaf` ve `/track.php` sunucu tarafından işlenir.
5. HTTPS etkinleştirin. Ziyaretçi kayıtları ve giriş oturumu HTTPS arkasında çalışacak şekilde ayarlanmıştır.

## Yönetim

- Panel adresi: `https://alan-adiniz/wordaf`
- Kullanıcı adı: `sametozyunsel`
- Parola: orijinal arşivdeki mevcut yönetici parolasıdır; bu paket parolayı değiştirmez.

Parola ve bcrypt özeti iki sürümde de aynı kalmıştır. Ortam değişkenleriyle `ADMIN_USER` veya `ADMIN_HASH` tanımlayarak bunları değiştirebilirsiniz; `ADMIN_HASH`, bcrypt biçiminde olmalıdır. Oturum imza anahtarı `SESSION_SECRET` ile verilebilir. Değişken verilmezse gizli anahtar `data/.session-secret` içinde otomatik oluşturulur.

## İstatistikler ve veri

Giriş/çıkış, günlük tekil ziyaretçi, toplam ziyaret, yaklaşık çevrimiçi sayısı, cihaz ve yönlendiren alan adı `/wordaf` panelinde gösterilir. IP adresi açık biçimde saklanmaz; günlük salt ile özetlenir. Kayıtlar `data/YYYY-MM-DD.log` dosyalarına, panel oturumları `data/sessions/` altına yazılır. `data/` klasörünün yazılabilir ve yedeklenebilir olduğundan emin olun.

Mevcut PHP sürümündeki `data/*.log` ve `data/.salt` dosyaları aynı biçimdedir; istenirse Node sürümündeki `data/` klasörüne taşınabilir. İstatistik dosyalarını silmek geçmiş verileri kalıcı olarak kaldırır.
