# Apple Pay w Budżecie

Każdy telefon przesyła płatności do własnej kolejki. Otwarcie Budżetu przy kasie nie jest potrzebne. Po sprawdzeniu kwoty i kategorii wybierasz „Dodaj” albo „Pomiń płatność”. Tylko zatwierdzone kwoty trafiają do wspólnego arkusza. Zmiana kategorii wpływa na kolejne sugestie tej osoby.

## 1. Przygotowanie Google Apps Script

Pierwszy test wykonaj na kopii budżetu z przykładowymi danymi. Kopia, skrypt i PWA muszą wskazywać ten sam plik. Do właściwego budżetu przejdź po sprawdzeniu obu profili.

1. W arkuszu wybierz **Rozszerzenia → Apps Script**. Zachowaj kopię wcześniejszego kodu. Wklej cały [Code.gs](google-apps-script/Code.gs) w miejsce starej wersji. Pliki TypeScript w tym katalogu służą wyłącznie do lokalnych testów.
2. W edytorze wybierz **Usługi → + → Google Sheets API** (wersja v4, identyfikator `Sheets`). Przy własnym projekcie Google Cloud włącz też Sheets API w tym projekcie. [Instrukcja usług zaawansowanych Google](https://developers.google.com/apps-script/guides/services/advanced).
3. Zapisz skrypt. Wybierz funkcję `setupPaymentProfiles` i uruchom ją raz w edytorze jako właściciel arkusza. Zatwierdź dostęp. Funkcja odczytuje identyfikator arkusza, sprawdza usługę Sheets i tworzy właściwości skryptu. Powtórne uruchomienie przy istniejących profilach przerywa działanie.
4. W **Ustawienia projektu → Właściwości skryptu** sprawdź `BUDGET_SPREADSHEET_ID` i `BUDGET_YEAR`. Domyślny rok to rok uruchomienia według czasu w Warszawie. Ustaw rok rzeczywistego budżetu, np. `2027`. Karty miesięcy mają nazwy bez roku, więc skrypt odmawia księgowania transakcji z innego roku. Rozlicz poprzedni rok przed zmianą arkusza.
5. Odczytaj `PAYMENT_PROFILES`. Są tam dwa profile o stałych identyfikatorach `one` oraz `two`. Każdy zawiera parę kluczy. Pierwszej osobie przekaż wyłącznie jej parę, drugiej jej własną. Klucz `shortcut` umożliwia wysyłanie, klucz `app` daje dostęp do listy, zatwierdzania i pomijania. Nie umieszczaj kluczy w repozytorium, zmiennych Vite, URL ani logach.
6. Zaktualizuj aplikację internetową przez **Wdróż → Zarządzaj wdrożeniami → Edytuj → Nowa wersja → Wdróż**. Zachowasz dotychczasowy URL. Dla pierwszego wdrożenia wybierz nową aplikację internetową. Automatyzacja korzysta z endpointu uruchamianego jako właściciel, dostępnego bez logowania do Google. [Dokumentacja wdrożeń](https://developers.google.com/apps-script/concepts/deployments).
7. Sprawdź adres kończący się na `/exec` w `VITE_APPS_SCRIPT_URL` oraz ID w `VITE_GOOGLE_SPREADSHEET_ID`. Zbuduj i opublikuj zaktualizowaną PWA zgodnie z procesem projektu. Po zmianie adresu skryptu lub ID arkusza podłącz telefony ponownie.

**Granice prywatności.** Kolejka, klucze i przypisania sprzedawców są we właściwościach projektu. Dostęp do projektu Apps Script należy ograniczyć do zaufanych osób. Edytorzy projektu mogą odczytać oba profile. Dotychczasowy model aplikacji przewiduje odczyt arkusza przez API i istniejące operacje ręcznego zapisu bez kluczy płatności. Nowe klucze chronią wyłącznie kolejkę i jej operacje. Przy publicznym odczycie arkusza jego kwoty są publiczne. Przed produkcyjnym udostępnieniem sprawdź uprawnienia do arkusza i istniejącego endpointu.

## 2. Konfiguracja każdego iPhone’a

1. Uruchom Budżet z ikony, której zwykle używasz. Otwórz **Płatności**, wklej swój klucz `app` i wybierz **Połącz telefon**. Klucz zostanie zapisany lokalnie w tej przeglądarce lub zainstalowanej PWA. Używaj zaufanego urządzenia.
2. W aplikacji **Skróty → Automatyzacja → + → Transakcja** wybierz używane karty, wszystkich sprzedawców i uruchamianie natychmiastowe, jeśli takie opcje są dostępne. Apple opisuje [wyzwalacz transakcji](https://support.apple.com/pl-pl/guide/shortcuts/apd65c67538a/ios) i [automatyczne uruchamianie](https://support.apple.com/pl-pl/guide/shortcuts/-apd602971e63/ios).
3. W nowej automatyzacji dodaj czynność **Pobierz zawartość URL**. Ustaw adres wdrożenia `/exec`, metodę **POST**, treść **JSON**. Wartości dynamiczne wybieraj z właściwości wejścia automatyzacji. [Wysyłanie danych w Skrótach](https://support.apple.com/pl-pl/guide/shortcuts/apd58d46713f/ios).

| Pole | Typ i źródło |
| --- | --- |
| `action` | Stały tekst `receivePayment` |
| `key` | Tekst, klucz `shortcut` tego telefonu |
| `amount` | Kwota z transakcji jako liczba lub tekst, np. `127,49 zł`. Wymagana dodatnia kwota z dokładnością do grosza |
| `currency` | Kod `PLN`. Użyj waluty transakcji. Stałą stosuj tylko przy pewności, że wszystkie przesyłane kwoty są w złotych |
| `merchant` | Nazwa sprzedawcy, opcjonalna. Bez niej wybierzesz kategorię samodzielnie |
| `paidAt` | Opcjonalna data transakcji w ISO 8601 ze strefą, np. `2027-09-15T17:42:00+02:00`. Bez daty skrypt przyjmie chwilę odbioru |
| `eventId` | Opcjonalny unikalny identyfikator zdarzenia. W razie ponowienia wyślij tę samą wartość. Jeśli Skróty nie udostępniają identyfikatora, można pominąć to pole |

4. Sprawdź odpowiedź jako słownik. Gdy `success` jest fałszywe, pokaż powiadomienie z polem `error`. Przy pierwszym uruchomieniu iOS może poprosić o dostęp do sieci. Nie wysyłaj numeru karty ani całej zawartości Portfela.
5. Powtórz powyższe kroki dla drugiego profilu na drugim telefonie.

Przykład treści do próby na kopii budżetu za 2027 rok

```json
{
  "action": "receivePayment",
  "key": "TU_WSTAW_KLUCZ_SHORTCUT",
  "merchant": "Lidl",
  "amount": "127,49",
  "currency": "PLN",
  "paidAt": "2027-09-15T17:42:00+02:00",
  "eventId": "proba-lidl-001"
}
```

W automatyzacji docelowej zastąp przykładowe dane zmiennymi. Stałe `eventId` uniemożliwi przyjmowanie kolejnych zakupów.

## 3. Sprawdzenie działania

- Po wysłaniu próby sprawdź `success: true`, otwórz Budżet i sprawdź licznik. Płatność powinna pojawić się tylko u nadawcy. Sam odbiór nie zmienia kwot. Lista odświeża się po powrocie do PWA, w trakcie używania co minutę oraz po dotknięciu ikony odświeżania.
- Wybierz Lidl i sprawdź dzień, kwotę oraz kategorię. Podpowiedź można zmienić przez dotknięcie pola kategorii. Jeśli w komórce było 10 zł, po zatwierdzeniu powinno być 137,49 zł. Sprawdź kartę „Wrzesień”, dzień 15 i właściwy wiersz oraz podsumowanie, jeśli test dotyczy bieżącego miesiąca.
- Wyślij to samo zdarzenie ponownie z identycznym ID. Drugiego wpisu nie powinno być. Zmień ID i prześlij podobną płatność w odstępie do pięciu minut. Oczekuj ostrzeżenia o duplikacie. Sprawdź pominięcie i brak zmiany kwoty.
- Kolejny zakup u tego samego sprzedawcy powinien otrzymać wybraną kategorię. Sprawdź niezależność przypisań drugiego profilu i sumowanie w tej samej komórce.
- Na każdym iPhonie sprawdź płatność przy terminalu z zamkniętym Budżetem. Porównaj kwotę i sprzedawcę z paragonem. Wyzwolenie Skrótu nie potwierdza rozliczenia przez bank. Pomiń zdarzenie z odrzuconej płatności.

## 4. Obsługa problemów

- **Brak internetu lub kwoty.** Skrót nie odtwarza historii z Portfela. Jeśli wysyłka się nie udała, sprawdź listę po odzyskaniu połączenia i w razie potrzeby dodaj wydatek ręcznie. Zwykłe wpisy Budżetu nadal mają kolejkę offline. Dostępność pól, Apple Watch i zakupy internetowe wymagają prób na urządzeniach. Integracja nie pobiera BLIK-a, przelewów ani historii kart fizycznych.
- **Niepewny wynik zapisu.** Odśwież listę. Jeśli widzisz „Dokończ zapis”, użyj tej akcji. Skrypt sprawdza anonimowy identyfikator zapisany razem z kwotą w jednej [operacji Sheets API](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets/batchUpdate). Nie dopisuj wówczas kwoty ręcznie. W czasie zatwierdzania unikaj równoczesnej edycji tej komórki poza skryptem.
- **Kategoria lub komórka.** Wzorzec musi zawierać podkategorię, która występuje dokładnie raz w B79:B257 miesiąca. Obsługiwane są puste komórki, liczby i proste formuły dodawania lub odejmowania do 100 znaków po dopisaniu kwoty. Przy konflikcie z ręcznym wpisem najpierw zakończ jego edycję i synchronizację.
- **Przechowywanie.** Limit to 150 oczekujących wpisów na profil. Przy kolejnych odbiorach skrypt usuwa zamknięte wpisy starsze niż 14 dni. W tym okresie pamięta ich identyfikatory. Przypisania sprzedawców pozostają do usunięcia we właściwościach skryptu. Projekt podlega [limitom Apps Script](https://developers.google.com/apps-script/guides/services/quotas).
- **Zmiana telefonu.** W ustawieniach płatności wybierz „Odłącz telefon” i wyłącz starą automatyzację. Odłączenie usuwa lokalny klucz. Aby unieważnić go po utracie urządzenia, zastąp klucze tego profilu w `PAYMENT_PROFILES` nowymi unikalnymi losowymi wartościami (co najmniej 32 znaki) i zachowaj identyfikator profilu. Skonfiguruj nowe urządzenie.
