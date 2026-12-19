# TrollForge — Troll Buildy do League of Legends

Polska aplikacja webowa (zero zależności npm, Node.js 24 + `node:sqlite`) do zapisywania prywatnych szkiców oraz publikowania troll buildów na **każdej postaci z League of Legends**. Dane bohaterów, przedmiotów, run i czarów pobierane są z publicznego **Riot Data Dragon (`pl_PL`)**.

## Najważniejsze funkcje
- Katalog wszystkich bohaterów League of Legends (`pl_PL`) z filtrami i podglądem buildów na każdej postaci
- Prywatne szkice i publiczne publikowanie buildów (6 przedmiotów, runy, czary, kolejność skilli, poradnik, tagi, Poziom Trolla 1–5)
- **Eksport do klienta LoL-a** (kopiowanie lub pobieranie Item Set JSON pod `Kolekcja → Przedmioty → Importuj`)
- **Troll Roulette** (`#/roulette`) — generator losowych buildów (Ultimate Bravery) z zapisem jednym kliknięciem
- **Suma statystyk z 6 przedmiotów** na żywo w kreatorze, na stronie buildu i w ruletce
- **Karta buildu PNG na Discorda** generowana w przeglądarce (`1200×630`)
- **Społecznościowy Winrate** (`Wygrałem / Przegrałem`) zapisywany w SQLite
- **Publiczne profile graczy** (`#/user/:nick`) z rangami, **Ranking / Hall of Shame** (`#/leaderboard`), **Porównywarka Build vs Build** (`#/compare`) i **Remixowanie** buildów
- **Pełne runy (6 run + 3 odłamki)**, **itemy startowe i sytuacyjne**, **tabela skilli 1–18**, **Hextech dymki (tooltips)**, **blokada duplikatów itemów i maks. 1 pary butów** oraz **linki `/b/:id` z podglądem Open Graph na Discorda**
- System kont (`Nick#Tag`), głosowanie, ulubione, komentarze i **Panel Admina** (`#/admin`)

## Uruchomienie lokalne

Wymagany **Node.js 24+**:

```bash
node server.mjs
```

Aplikacja uruchomi się pod adresem `http://localhost:3456`.

Konto testowe (gdy `SEED_DEMO=true`):
- Nick: `SzalonyTeemo`
- Hasło: `troll123`

## Uruchomienie przez Docker Compose (serwer produkcyjny)

```bash
cp .env.example .env
docker compose up -d --build
```

Domyślnie strona wstaje przez **Caddy** na porcie `80` (`SITE_ADDRESS=:80`). Po podpięciu domeny ustaw w pliku `.env`:

```env
SITE_ADDRESS=twojadomena.me
```

i uruchom ponownie:

```bash
docker compose up -d
```

Caddy automatycznie wygeneruje i odnowi darmowy certyfikat HTTPS (Let's Encrypt).

## Tutorial: wdrożenie za darmo z GitHub Student Developer Pack

> **Ważna uwaga (2026):** DigitalOcean nie należy już do GitHub Student Developer Pack, a Heroku ma ulotny system plików (resetuje plik SQLite przy restarcie dyno). Najlepsza i najprostsza opcja z pakietu to **Microsoft Azure for Students ($100 kredytów, bez karty)** + opcjonalna **darmowa domena `.me` (Namecheap)** lub **`.dev` / `.app` (Name.com)**.

### 1. Wrzuć projekt na GitHub
W katalogu projektu:

```bash
git init
git add .
git commit -m "Initial TrollForge"
git branch -M main
git remote add origin https://github.com/TWOJ_NICK/trollforge.git
git push -u origin main
```

Baza `data/` oraz `.env` są już w `.gitignore`, więc prywatne dane nie trafią do repozytorium.

### 2. Utwórz maszynę wirtualną na Azure for Students
1. Wejdź na [education.github.com/pack](https://education.github.com/pack) i aktywuj **Microsoft Azure** ($100 kredytów).
2. W portalu Azure kliknij **Create a resource → Virtual Machine**.
3. Ustawienia:
   - **Image:** Ubuntu Server 24.04 LTS
   - **Size:** `Standard_B1s` lub `Standard_B2ts_v2` (tania instancja — $100 kredytów wystarczy na długo)
   - **Authentication:** SSH public key (pobierz plik `.pem`) lub hasło
   - **Public inbound ports:** zaznacz `HTTP (80)`, `HTTPS (443)` oraz `SSH (22)`
4. Po utworzeniu skopiuj **Public IP address** serwera.

### 3. Zainstaluj Docker i odpal TrollForge
Połącz się przez SSH:

```bash
ssh azureuser@IP_SERWERA
```

Zainstaluj Dockera i uruchom aplikację:

```bash
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER
# Wyloguj się i zaloguj ponownie, żeby zadziałała grupa docker:
exit
```

Po ponownym zalogowaniu:

```bash
git clone https://github.com/TWOJ_NICK/trollforge.git
cd trollforge
cp .env.example .env
docker compose up -d --build
```

Gotowe! Strona działa pod adresem `http://IP_SERWERA`.

### 4. Podłącz darmową domenę i automatyczne HTTPS
1. W GitHub Student Developer Pack odbierz darmową domenę na rok (**Namecheap** `.me` albo **Name.com** `.dev` / `.app`).
2. W panelu DNS domeny dodaj rekord **A**:
   - **Host / Name:** `@`
   - **Value / IPv4:** `IP_SERWERA`
3. Na serwerze edytuj `.env`:

```bash
nano .env
# Zmień SITE_ADDRESS=:80 na np. SITE_ADDRESS=twojadomena.me
docker compose up -d
```

Po chwili strona będzie dostępna po **`https://twojadomena.me`**.

### 5. Aktualizacja strony i kopia zapasowa SQLite
Aktualizacja po wrzuceniu zmian na GitHuba:

```bash
cd ~/trollforge
git pull
docker compose up -d --build
```

Kopia zapasowa bazy danych:

```bash
docker compose cp app:/app/data/trollbuilds.db ./backup-trollbuilds.db
```

Aby wystartować z czystą bazą (bez kont testowych), ustaw `SEED_DEMO=false` w `.env` przed pierwszym uruchomieniem.

## Konto administratora i Panel Admina (`#/admin`)

Panel admina pozwala zarządzać kontami (dodawanie, nadawanie/odbieranie roli `admin`, banowanie/odbanowanie, reset haseł, usuwanie), moderować wszystkie buildy (również prywatne szkice) oraz usuwać komentarze.

Na serwerze produkcyjnym ustaw w `.env`:

```env
ADMIN_LOGIN=twojlogin#tag
ADMIN_PASSWORD=TwojeMocneHaslo
```

lub uruchom ręcznie:

```bash
docker compose exec app node scripts/set-admin.mjs "twojlogin#tag" "TwojeMocneHaslo"
```

(Nie wpisuj prawdziwego hasła do publicznego repozytorium GitHub — plik `.env` jest już w `.gitignore`.)

## Automatyczny codzienny backup bazy SQLite (Azure VM)

Skrypt [scripts/backup-azure.sh](scripts/backup-azure.sh) wykonuje bezpieczny online backup (`VACUUM INTO`) w trybie WAL bez zatrzymywania strony i automatycznie usuwa kopie starsze niż 7 dni.

Uruchom raz na serwerze Azure:

```bash
chmod +x ~/trollforge/scripts/backup-azure.sh
~/trollforge/scripts/backup-azure.sh
(crontab -l 2>/dev/null; echo "0 4 * * * /home/azureuser/trollforge/scripts/backup-azure.sh >> /home/azureuser/backups/backup.log 2>&1") | crontab -
```

Kopie zapisują się codziennie o 04:00 w katalogu `~/backups/`.
