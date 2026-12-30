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

  var state = {
    service: null,
    dateIndex: null,
    dateObj: null,
    time: null,
    name: "",
    phone: "",
    car: ""
  };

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
  }

  function updateMainButton(n) {
    if (!tg) return;
    if (n === 3) {
      tg.MainButton.setText("ПОДТВЕРДИТЬ ЗАПИСЬ");
      tg.MainButton.show();
      tg.MainButton.onClick(submitBooking);
    } else {
      tg.MainButton.hide();
    }
  }

  // Inside Telegram the native blue MainButton handles confirmation;
  // the in-page gold button is only for the standalone (outside-Telegram) demo view.
  if (inTelegram) {
    document.getElementById("btn-confirm").style.display = "none";
  }

  // ---------- STEP 1: SERVICES ----------
  function renderServices() {
    var list = document.getElementById("service-list");
    list.innerHTML = "";
    SERVICES.forEach(function (svc) {
      var card = document.createElement("div");
      card.className = "service-card";
      card.dataset.id = svc.id;
      card.innerHTML =
        '<div class="service-info">' +
          "<h3>" + svc.name + "</h3>" +
          "<p>" + svc.desc + "</p>" +
        "</div>" +
        '<div class="service-meta">' +
          '<div class="service-price">' + formatPrice(svc.price) + "</div>" +
          '<div class="service-duration">' + formatDuration(svc.duration) + "</div>" +
        "</div>";
      card.addEventListener("click", function () {
        state.service = svc;
        document.querySelectorAll(".service-card").forEach(function (c) { c.classList.remove("selected"); });
        card.classList.add("selected");
        if (tg) tg.HapticFeedback.impactOccurred("light");
        setTimeout(function () { goToStep(2); renderDates(); }, 150);
      });
      list.appendChild(card);
    });
  }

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
      '<div class="summary-row"><span>Услуга</span><b>' + state.service.name + "</b></div>" +
      '<div class="summary-row"><span>Дата</span><b>' + dateStr + "</b></div>" +
      '<div class="summary-row"><span>Время</span><b>' + state.time + "</b></div>" +
      '<div class="summary-row"><span>Стоимость</span><b>' + formatPrice(state.service.price) + "</b></div>";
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
      service: state.service.name,
      price: state.service.price,
      duration: state.service.duration,
      date: formatDate(state.dateObj),
      time: state.time,
      name: state.name,
      phone: state.phone,
      car: state.car,
      user_id: tg && tg.initDataUnsafe && tg.initDataUnsafe.user ? tg.initDataUnsafe.user.id : null,
      username: tg && tg.initDataUnsafe && tg.initDataUnsafe.user ? tg.initDataUnsafe.user.username : null
    };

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
  renderServices();
  goToStep(1);
})();
