(function () {
  "use strict";

  var tg = window.Telegram ? window.Telegram.WebApp : null;
  var inTelegram = !!(tg && tg.initData);
  if (tg) {
    tg.ready();
    tg.expand();
    try { tg.setHeaderColor("#0b0c10"); } catch (e) {}
    try { tg.setBackgroundColor("#0b0c10"); } catch (e) {}
  }

  // ---------- DATA ----------
  var SERVICES = [
    { id: "wash", name: "Мойка и детейлинг", desc: "Ручная мойка, чернение резины, полный уход за кузовом", price: 3500, duration: 60 },
    { id: "interior", name: "Химчистка салона", desc: "Глубокая чистка сидений, ковров, потолка и пластика", price: 9000, duration: 180 },
    { id: "polish", name: "Полировка + керамика", desc: "Абразивная полировка кузова и нанесение керамического покрытия", price: 25000, duration: 300 },
    { id: "wrap", name: "Оклейка плёнкой", desc: "Защитная или декоративная плёнка по кузову", price: 60000, duration: 480 }
  ];

  // occupied demo slots per date index (0 = today) — for demo purposes only
  var TAKEN = {
    0: ["11:00", "15:00"],
    1: ["10:00", "13:00", "17:00"],
    2: ["09:00"],
    3: ["12:00", "16:00", "18:00"],
    4: [],
    5: ["10:00", "11:00"],
    6: ["14:00"]
  };

  var SLOT_TIMES = ["09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00", "17:00", "18:00"];
  var WEEKDAYS = ["ВС", "ПН", "ВТ", "СР", "ЧТ", "ПТ", "СБ"];
  var STORAGE_KEY = "apexDetailActiveBooking";

  var state = {
    services: [],
    dateIndex: null,
    dateObj: null,
    time: null,
    name: "",
    phone: "",
    car: ""
  };

  function totalPrice() {
    return state.services.reduce(function (sum, s) { return sum + s.price; }, 0);
  }
  function totalDuration() {
    return state.services.reduce(function (sum, s) { return sum + s.duration; }, 0);
  }

  function pluralRu(n, one, few, many) {
    var mod10 = n % 10, mod100 = n % 100;
    if (mod100 > 10 && mod100 < 20) return many;
    if (mod10 === 1) return one;
    if (mod10 > 1 && mod10 < 5) return few;
    return many;
  }

  // ---------- STEP NAVIGATION ----------
  function goToStep(n) {
    document.querySelectorAll(".screen").forEach(function (s) { s.classList.remove("active"); });
    document.getElementById("screen-" + n).classList.add("active");

    document.querySelectorAll(".progress-step").forEach(function (el) {
      var step = parseInt(el.getAttribute("data-step"), 10);
      el.classList.remove("active", "done");
      if (step === n) el.classList.add("active");
      else if (step < n) el.classList.add("done");
    });

    updateMainButton(n);
    updateBackButton(n);
  }

  var mainButtonHandler = null;
  function setMainButtonAction(text, handler) {
    if (!tg) return;
    if (mainButtonHandler) tg.MainButton.offClick(mainButtonHandler);
    mainButtonHandler = handler;
    tg.MainButton.setText(text);
    tg.MainButton.onClick(mainButtonHandler);
    tg.MainButton.show();
  }

  function updateMainButton(n) {
    if (!tg) return;
    if (n === 1) {
      if (state.services.length > 0) {
        setMainButtonAction("ДАЛЕЕ К ВЫБОРУ ДАТЫ", goToStep2FromServices);
      } else {
        tg.MainButton.hide();
      }
    } else if (n === 3) {
      setMainButtonAction("ПОДТВЕРДИТЬ ЗАПИСЬ", submitBooking);
    } else {
      tg.MainButton.hide();
    }
  }

  var backButtonHandler = null;
  function setBackButtonAction(handler) {
    if (!tg || !tg.BackButton) return;
    if (backButtonHandler) tg.BackButton.offClick(backButtonHandler);
    backButtonHandler = handler;
    tg.BackButton.onClick(backButtonHandler);
    tg.BackButton.show();
  }

  function updateBackButton(n) {
    if (!tg || !tg.BackButton) return;
    if (n === 2) {
      setBackButtonAction(function () { goToStep(1); });
    } else if (n === 3) {
      setBackButtonAction(function () { goToStep(2); });
    } else {
      tg.BackButton.hide();
    }
  }

  // Inside Telegram the native blue MainButton handles the main action, so the
  // in-page gold button is only for the standalone (outside-Telegram) demo view.
  // The in-page "← Назад" link stays visible everywhere, including in Telegram:
  // native BackButton support depends on the client's Bot API version, so this
  // is the one way back that always works.
  if (inTelegram) {
    document.getElementById("btn-confirm").style.display = "none";
    document.getElementById("btn-next-step1").style.display = "none";
  }
  document.getElementById("btn-back-2").addEventListener("click", function () { goToStep(1); });
  document.getElementById("btn-back-3").addEventListener("click", function () { goToStep(2); });

  // ---------- STEP 1: SERVICES (multi-select) ----------
  function renderServices() {
    var list = document.getElementById("service-list");
    list.innerHTML = "";
    SERVICES.forEach(function (svc) {
      var card = document.createElement("div");
      card.className = "service-card";
      card.dataset.id = svc.id;
      card.innerHTML =
        '<div class="service-check"></div>' +
        '<div class="service-info">' +
          "<h3>" + svc.name + "</h3>" +
          "<p>" + svc.desc + "</p>" +
        "</div>" +
        '<div class="service-meta">' +
          '<div class="service-price">' + formatPrice(svc.price) + "</div>" +
          '<div class="service-duration">' + formatDuration(svc.duration) + "</div>" +
        "</div>";
      card.addEventListener("click", function () {
        var idx = state.services.findIndex(function (s) { return s.id === svc.id; });
        if (idx === -1) {
          state.services.push(svc);
          card.classList.add("selected");
        } else {
          state.services.splice(idx, 1);
          card.classList.remove("selected");
        }
        if (tg) tg.HapticFeedback.impactOccurred("light");
        updateServicesSummary();
        updateMainButton(1);
      });
      list.appendChild(card);
    });
    updateServicesSummary();
  }

  function updateServicesSummary() {
    var count = state.services.length;
    var countEl = document.getElementById("services-summary-count");
    var totalEl = document.getElementById("services-summary-total");
    var durationEl = document.getElementById("services-summary-duration");
    var nextBtn = document.getElementById("btn-next-step1");

    countEl.textContent = count
      ? count + " " + pluralRu(count, "услуга", "услуги", "услуг") + " выбрано"
      : "Услуги не выбраны";
    totalEl.textContent = formatPrice(totalPrice());
    durationEl.textContent = formatDuration(totalDuration());
    nextBtn.disabled = count === 0;
  }

  function goToStep2FromServices() {
    if (!state.services.length) return;
    if (tg) tg.HapticFeedback.impactOccurred("light");
    goToStep(2);
    renderDates();
  }

  document.getElementById("btn-next-step1").addEventListener("click", goToStep2FromServices);

  // ---------- STEP 2: DATE & SLOTS ----------
  function renderDates() {
    var wrap = document.getElementById("date-list");
    wrap.innerHTML = "";
    var today = new Date();

    for (var i = 0; i < 7; i++) {
      var d = new Date(today);
      d.setDate(today.getDate() + i);

      var chip = document.createElement("div");
      chip.className = "date-chip";
      chip.dataset.index = i;
      chip.innerHTML =
        '<div class="dow">' + (i === 0 ? "Сегодня" : WEEKDAYS[d.getDay()]) + "</div>" +
        '<div class="dnum">' + d.getDate() + "</div>";

      chip.addEventListener("click", function () {
        var idx = parseInt(this.dataset.index, 10);
        state.dateIndex = idx;
        var dt = new Date(today);
        dt.setDate(today.getDate() + idx);
        state.dateObj = dt;
        state.time = null;
        document.querySelectorAll(".date-chip").forEach(function (c) { c.classList.remove("selected"); });
        this.classList.add("selected");
        if (tg) tg.HapticFeedback.selectionChanged();
        renderSlots(idx);
      });

      wrap.appendChild(chip);
    }

    // auto-select today
    wrap.firstChild.click();
  }

  function renderSlots(dateIndex) {
    var wrap = document.getElementById("slot-list");
    wrap.innerHTML = "";
    var taken = TAKEN[dateIndex] || [];

    SLOT_TIMES.forEach(function (time) {
      var isTaken = taken.indexOf(time) !== -1;
      var slot = document.createElement("div");
      slot.className = "slot" + (isTaken ? " taken" : "");
      slot.textContent = time;

      if (!isTaken) {
        slot.addEventListener("click", function () {
          state.time = time;
          document.querySelectorAll(".slot").forEach(function (s) { s.classList.remove("selected"); });
          slot.classList.add("selected");
          if (tg) tg.HapticFeedback.impactOccurred("light");
          setTimeout(function () { goToStep(3); renderSummary(); prefillUser(); }, 150);
        });
      }
      wrap.appendChild(slot);
    });
  }

  // ---------- STEP 3: CONTACTS ----------
  function prefillUser() {
    if (!tg) return;
    var u = tg.initDataUnsafe && tg.initDataUnsafe.user;
    if (u) {
      var fullName = [u.first_name, u.last_name].filter(Boolean).join(" ");
      var input = document.getElementById("input-name");
      if (fullName && !input.value) input.value = fullName;
    }
  }

  function renderSummary() {
    var card = document.getElementById("summary-card");
    var dateStr = formatDate(state.dateObj);
    card.innerHTML =
      state.services.map(function (s) {
        return '<div class="summary-row"><span>' + s.name + "</span><b>" + formatPrice(s.price) + "</b></div>";
      }).join("") +
      '<div class="summary-row"><span>Дата</span><b>' + dateStr + "</b></div>" +
      '<div class="summary-row"><span>Время</span><b>' + state.time + "</b></div>" +
      '<div class="summary-row"><span>Итого</span><b>' + formatPrice(totalPrice()) + "</b></div>";
  }

  function formatPrice(p) { return p.toLocaleString("ru-RU") + " ₽"; }
  function formatDuration(min) {
    if (min < 60) return min + " мин";
    var h = Math.floor(min / 60), m = min % 60;
    return h + " ч" + (m ? " " + m + " мин" : "");
  }
  function formatDate(d) {
    return d.toLocaleDateString("ru-RU", { day: "numeric", month: "long" });
  }

  function showToast(text) {
    var t = document.getElementById("toast");
    t.textContent = text;
    t.classList.add("show");
    setTimeout(function () { t.classList.remove("show"); }, 2600);
  }

  function validate() {
    state.name = document.getElementById("input-name").value.trim();
    state.phone = document.getElementById("input-phone").value.trim();
    state.car = document.getElementById("input-car").value.trim();

    var consentInput = document.getElementById("input-consent");
    var consentLabel = consentInput.closest(".consent");

    if (!state.services.length) { showToast("Выберите хотя бы одну услугу"); return false; }
    if (!state.name) { showToast("Укажите имя"); return false; }
    if (!state.phone) { showToast("Укажите телефон"); return false; }
    if (!state.car) { showToast("Укажите модель автомобиля"); return false; }
    if (!consentInput.checked) {
      consentLabel.classList.add("invalid");
      showToast("Подтвердите согласие на обработку персональных данных");
      return false;
    }
    consentLabel.classList.remove("invalid");
    return true;
  }

  var SUBMIT_COOLDOWN_MS = 5000;
  var lastSubmitAt = 0;

  function submitBooking() {
    var now = Date.now();
    if (now - lastSubmitAt < SUBMIT_COOLDOWN_MS) return;

    if (!validate()) return;
    lastSubmitAt = now;

    var payload = {
      services: state.services.map(function (s) { return { name: s.name, price: s.price, duration: s.duration }; }),
      price: totalPrice(),
      duration: totalDuration(),
      date: formatDate(state.dateObj),
      time: state.time,
      name: state.name,
      phone: state.phone,
      car: state.car,
      user_id: tg && tg.initDataUnsafe && tg.initDataUnsafe.user ? tg.initDataUnsafe.user.id : null,
      username: tg && tg.initDataUnsafe && tg.initDataUnsafe.user ? tg.initDataUnsafe.user.username : null
    };

    saveActiveBooking(payload);

    if (tg) {
      tg.MainButton.showProgress(false);
      try {
        tg.sendData(JSON.stringify(payload));
      } catch (e) {
        showToast("Не удалось отправить данные");
        tg.MainButton.hideProgress();
      }
    } else {
      showToast("Запись оформлена (демо-режим вне Telegram)");
      console.log("Booking payload:", payload);
    }
  }

  // ---------- ACTIVE BOOKING PERSISTENCE ----------
  function saveActiveBooking(payload) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        services: payload.services.map(function (s) { return s.name; }),
        totalPrice: payload.price,
        totalDuration: payload.duration,
        dateISO: state.dateObj.toISOString(),
        dateDisplay: payload.date,
        time: payload.time,
        car: payload.car
      }));
    } catch (e) {
      console.warn("Не удалось сохранить активную запись:", e.message);
    }
  }

  function getActiveBooking() {
    var raw;
    try {
      raw = localStorage.getItem(STORAGE_KEY);
    } catch (e) {
      return null;
    }
    if (!raw) return null;

    var rec;
    try {
      rec = JSON.parse(raw);
    } catch (e) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    if (!rec || !rec.dateISO) return null;

    var bookingDate = new Date(rec.dateISO);
    bookingDate.setHours(0, 0, 0, 0);
    var today = new Date();
    today.setHours(0, 0, 0, 0);

    if (bookingDate < today) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return rec;
  }

  function renderBookedSummary(rec) {
    var card = document.getElementById("booked-summary");
    card.innerHTML =
      '<div class="summary-row"><span>Услуги</span><b>' + rec.services.join(", ") + "</b></div>" +
      '<div class="summary-row"><span>Дата</span><b>' + rec.dateDisplay + "</b></div>" +
      '<div class="summary-row"><span>Время</span><b>' + rec.time + "</b></div>" +
      '<div class="summary-row"><span>Авто</span><b>' + rec.car + "</b></div>" +
      '<div class="summary-row"><span>Итого</span><b>' + formatPrice(rec.totalPrice) + "</b></div>";
  }

  function showBookedScreen(rec) {
    document.querySelector(".progress").style.display = "none";
    document.querySelectorAll(".screen").forEach(function (s) { s.classList.remove("active"); });
    document.getElementById("screen-booked").classList.add("active");
    renderBookedSummary(rec);
    if (tg) {
      tg.MainButton.hide();
      if (tg.BackButton) tg.BackButton.hide();
    }
  }

  function startNewBooking() {
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}
    state.services = [];
    state.dateIndex = null;
    state.dateObj = null;
    state.time = null;
    state.name = "";
    state.phone = "";
    state.car = "";
    document.querySelector(".progress").style.display = "";
    renderServices();
    goToStep(1);
  }

  document.getElementById("btn-new-booking").addEventListener("click", startNewBooking);

  document.getElementById("btn-confirm").addEventListener("click", submitBooking);

  // ---------- CONSENT & POLICY MODAL ----------
  document.getElementById("input-consent").addEventListener("change", function () {
    if (this.checked) {
      this.closest(".consent").classList.remove("invalid");
    }
  });

  var policyOverlay = document.getElementById("policy-overlay");

  document.getElementById("link-policy").addEventListener("click", function (e) {
    e.preventDefault();
    e.stopPropagation();
    policyOverlay.classList.add("show");
  });

  document.getElementById("policy-close").addEventListener("click", function () {
    policyOverlay.classList.remove("show");
  });

  policyOverlay.addEventListener("click", function (e) {
    if (e.target === policyOverlay) policyOverlay.classList.remove("show");
  });

  // ---------- INIT ----------
  var activeBooking = getActiveBooking();
  if (activeBooking) {
    showBookedScreen(activeBooking);
  } else {
    renderServices();
    goToStep(1);
  }
})();
