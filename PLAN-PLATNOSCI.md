# Plan wdrożenia płatności Apple Pay

## 1. Odbiór i prywatność

- Rozszerzyć istniejący Apps Script o POST dla Skrótów i PWA. Rozpoznawać profil po kluczu po stronie serwera. Dla każdej osoby rozdzielić klucz do wysyłania i klucz do rozliczania. Nie publikować kluczy w Vite ani w adresie URL.
- Trzymać kolejkę i pamięć sprzedawców we właściwościach skryptu. Wspólny arkusz może być czytelny publicznie. Ograniczyć rozmiar i czas przechowywania rozliczonych wpisów.
- Walidować PLN, grosze i czas. Rozpoznawać powtórzenie tego samego identyfikatora oraz oznaczać podobne płatności tej samej osoby w ciągu 5 minut. Nie odrzucać automatycznie drugiego zakupu.

## 2. Rozliczenie

- Pod wspólną blokadą zapisów ustalać miesiąc i dzień w strefie Europe/Warsaw. Sprawdzać rok budżetu, kategorię wydatku i zawartość komórki. Dodawać do istniejącej kwoty lub prostej formuły. Odrzucać niejednoznaczne cele.
- Zapisywać kwotę i anonimowy znacznik operacji razem przez Sheets API. Po utracie odpowiedzi umożliwić wznowienie bez ponownego doliczenia. Tylko zatwierdzenie uczy kategorii. Pominięcie nie zmienia budżetu.

## 3. PWA

- Dodać zakładkę „Płatności” z licznikiem, podłączeniem i odłączeniem telefonu, listą oraz szczegółami. Odświeżać po powrocie do aplikacji i na żądanie.
- Dopasowywać podpowiedzi do rzeczywistych kategorii z arkusza. Dać pierwszeństwo wyborom właściciela. Umożliwić zmianę kategorii, zatwierdzenie i pominięcie.
- Po rozliczeniu odświeżać dane budżetu. Zachować dotychczasowe wpisy offline i szkice. Odbiór i rozliczanie Apple Pay wymagają sieci.

## 4. Weryfikacja i uruchomienie

- Sprawdzić izolację profili, ponowienia, duplikaty, daty, poprawność sum i awarie na wykonującym się kodzie Apps Script z atrapami Google.
- Sprawdzić widoki telefonu, licznik, przepływ rozliczenia i regresje w Playwright. Uruchomić testy jednostkowe, lint i kompilację.
- Udokumentować konfigurację Apps Script i dwóch automatyzacji. Oddzielnie zweryfikować wdrożenie i realną płatność na każdym iPhonie po konfiguracji usług.
