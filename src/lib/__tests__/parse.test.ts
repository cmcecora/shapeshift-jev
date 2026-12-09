import { describe, expect, test } from "bun:test";
import { parseEvent } from "@/lib/parse/event";
import { parseReminder } from "@/lib/parse/reminder";
import { parseTodo } from "@/lib/parse/todo";
import { parseTimer, formatClock } from "@/lib/parse/timer";
import { parseHabit } from "@/lib/parse/habit";
import { parseColor } from "@/lib/parse/color";
import { parseSplit } from "@/lib/parse/split";
import { parseExpense } from "@/lib/parse/expense";
import { parseConvert } from "@/lib/parse/convert";
import { evaluate, parseCalc } from "@/lib/parse/calc";
import { parseTravel } from "@/lib/parse/travel";
import { parsePoll } from "@/lib/parse/poll";
import { parseContact } from "@/lib/parse/contact";
import { parseLink } from "@/lib/parse/link";
import { parseNote } from "@/lib/parse/note";
import { shades, hexToOklch, oklchToHex } from "@/lib/color";

// Tuesday 22 Sep 2026, 10:00 local
const REF = new Date(2026, 8, 22, 10, 0);

describe("event", () => {
  test("dinner with priya friday 8pm", () => {
    const e = parseEvent("dinner with priya friday 8pm", REF);
    expect(e.title).toBe("Dinner");
    expect(e.people).toEqual(["Priya"]);
    expect(e.date?.getDay()).toBe(5);
    expect(e.date?.getHours()).toBe(20);
    expect(e.hasTime).toBe(true);
  });
  test("on zoom → link", () => {
    const e = parseEvent("dinner with priya friday 8pm on zoom", REF);
    expect(e.link).toBe("Zoom");
    expect(e.people).toEqual(["Priya"]);
    expect(e.title).toBe("Dinner");
  });
  test("multiple people", () => {
    expect(parseEvent("lunch with rahul and anna tomorrow", REF).people).toEqual(["Rahul", "Anna"]);
  });
  test("partial: no date", () => {
    const e = parseEvent("coffee with sam", REF);
    expect(e.date).toBeNull();
    expect(e.title).toBe("Coffee");
  });
  test("location", () => {
    const e = parseEvent("team sync at blue tokai monday 10am", REF);
    expect(e.location).toBe("Blue Tokai");
    expect(e.title).toBe("Team sync");
  });
  test("empty", () => {
    expect(parseEvent("", REF).title).toBe("");
  });
});

describe("reminder", () => {
  test("remind me to call mom tomorrow", () => {
    const r = parseReminder("remind me to call mom tomorrow", REF);
    expect(r.task).toBe("Call mom");
    expect(r.when?.getDate()).toBe(23);
    expect(r.hasTime).toBe(false);
  });
  test("urgent word stripped", () => {
    expect(parseReminder("remind me to pay rent tomorrow urgent", REF).task).toBe("Pay rent");
  });
  test("with time", () => {
    const r = parseReminder("remind me to stretch at 4pm", REF);
    expect(r.hasTime).toBe(true);
    expect(r.task).toBe("Stretch");
  });
  test("no time", () => {
    expect(parseReminder("remind me to water plants", REF).when).toBeNull();
  });
  test("don't forget", () => {
    expect(parseReminder("don't forget to email ravi", REF).task).toBe("Email ravi");
  });
});

describe("todo", () => {
  test("buy milk, eggs, bread and coffee", () => {
    const t = parseTodo("buy milk, eggs, bread and coffee");
    expect(t.items).toEqual(["Milk", "Eggs", "Bread", "Coffee"]);
    expect(t.verb).toBe("buy");
  });
  test("newlines", () => expect(parseTodo("wash car\nfile taxes").items).toEqual(["Wash car", "File taxes"]));
  test("ampersand", () => expect(parseTodo("pens & paper").items).toEqual(["Pens", "Paper"]));
  test("drops empties", () => expect(parseTodo("a,, b ,").items).toEqual(["A", "B"]));
  test("prefix", () => expect(parseTodo("todo: laundry; dishes").items).toEqual(["Laundry", "Dishes"]));
});

describe("timer", () => {
  test("25 min focus", () => expect(parseTimer("25 min focus")).toEqual({ seconds: 1500, label: "Focus" }));
  test("timer 10 minutes", () => expect(parseTimer("timer 10 minutes").seconds).toBe(600));
  test("1h 30m", () => expect(parseTimer("1h 30m").seconds).toBe(5400));
  test("pomodoro", () => expect(parseTimer("pomodoro").seconds).toBe(1500));
  test("no duration", () => expect(parseTimer("stopwatch").seconds).toBeNull());
  test("seconds", () => expect(parseTimer("45 sec plank").seconds).toBe(45));
  test("clock", () => {
    expect(formatClock(1500)).toBe("25:00");
    expect(formatClock(5400)).toBe("1:30:00");
  });
});

describe("habit", () => {
  test("meditate every morning", () => {
    const h = parseHabit("meditate every morning");
    expect(h.title).toBe("Meditate");
    expect(h.days).toHaveLength(7);
    expect(h.label).toBe("Every morning");
  });
  test("gym 3x a week", () => {
    const h = parseHabit("gym 3x a week");
    expect(h.title).toBe("Gym");
    expect(h.perWeek).toBe(3);
    expect(h.days).toEqual([1, 3, 5]);
  });
  test("weekday names", () => expect(parseHabit("run on monday and thursday").days).toEqual([1, 4]));
  test("daily", () => expect(parseHabit("read daily").title).toBe("Read"));
  test("weekdays", () => expect(parseHabit("journal weekdays").days).toEqual([1, 2, 3, 4, 5]));
});

describe("color", () => {
  test("hex 6", () => expect(parseColor("#ff6b35").hex).toBe("#ff6b35"));
  test("hex 3", () => expect(parseColor("#f60").hex).toBe("#ff6600"));
  test("rgb", () => expect(parseColor("rgb(255, 107, 53)").hex).toBe("#ff6b35"));
  test("named, last word wins", () => {
    const c = parseColor("a warm sunset orange");
    expect(c.source).toBe("named");
    expect(c.name).toBe("orange");
  });
  test("minecraft diamond → reference color", () => {
    expect(parseColor("minecraft diamond")).toEqual({ hex: "#4aedd9", name: "minecraft diamond", source: "named" });
  });
  test("reference beats plain name", () => expect(parseColor("tiffany blue").hex).toBe("#0abab5"));
  test("hyphen and spacing variants", () => expect(parseColor("coca-cola red").hex).toBe("#f40009"));
  test("gem", () => expect(parseColor("ruby").name).toBe("ruby"));
  test("evocative word when nothing else", () => expect(parseColor("the color of the ocean").name).toBe("ocean"));
  test("plain name still beats evocative", () => expect(parseColor("a warm sunset orange").name).toBe("orange"));
  test("mood fallback", () => expect(parseColor("something cozy", "warm").source).toBe("mood"));
  test("nothing", () => expect(parseColor("hmm").hex).toBeNull());
  test("oklch round trip and 5 shades", () => {
    const o = hexToOklch("#3b5bdb")!;
    expect(oklchToHex(o)).toBe("#3b5bdb");
    expect(shades("#ff6b35")).toHaveLength(5);
  });
});

describe("split", () => {
  test("split 2400 between 3", () => expect(parseSplit("split 2400 between 3")).toEqual({ total: 2400, people: 3, currency: "₹" }));
  test("dollars", () => expect(parseSplit("split $90 among four").currency).toBe("$"));
  test("names", () => expect(parseSplit("split 900 between me, rahul and priya").people).toBe(3));
  test("ways", () => expect(parseSplit("1,200 4 ways").total).toBe(1200));
  test("partial", () => expect(parseSplit("split 500")).toEqual({ total: 500, people: null, currency: "₹" }));
});

describe("expense", () => {
  test("spent 450 on uber", () => expect(parseExpense("spent 450 on uber")).toMatchObject({ amount: 450, item: "Uber" }));
  test("rs prefix", () => expect(parseExpense("paid rs. 1,299 for headphones").amount).toBe(1299));
  test("at", () => expect(parseExpense("120 at starbucks").item).toBe("Starbucks"));
  test("no amount", () => expect(parseExpense("spent on lunch").amount).toBeNull());
  test("k suffix", () => expect(parseExpense("spent 2k on groceries").amount).toBe(2000));
});

describe("convert", () => {
  test("5 miles in km", () => {
    const c = parseConvert("5 miles in km");
    expect(c.from).toBe("mi");
    expect(c.to).toBe("km");
    expect(c.result).toBeCloseTo(8.047, 2);
  });
  test("72f to c", () => expect(parseConvert("72f to c").result).toBeCloseTo(22.22, 1));
  test("kg to lbs", () => expect(parseConvert("10 kg to lbs").result).toBeCloseTo(22.05, 1));
  test("partial with default target", () => expect(parseConvert("100 km").to).toBe("mi"));
  test("degrees phrasing", () => expect(parseConvert("30 degrees c in f").result).toBeCloseTo(86, 1));
  test("nothing", () => expect(parseConvert("hello").value).toBeNull());
});

describe("calc", () => {
  test("18% of 3450", () => expect(parseCalc("18% of 3450").result).toBeCloseTo(621));
  test("(120+80)*3", () => expect(parseCalc("(120+80)*3").result).toBe(600));
  test("precedence", () => expect(evaluate("2+3*4^2")).toBe(50));
  test("right assoc power", () => expect(evaluate("2^3^2")).toBe(512));
  test("unary minus", () => expect(evaluate("-3+5")).toBe(2));
  test("x and ÷", () => expect(parseCalc("12 x 4 ÷ 2").result).toBe(24));
  test("invalid", () => expect(parseCalc("(1+").result).toBeNull());
  test("percent off", () => expect(parseCalc("20% off 1500").result).toBe(1200));
});

describe("travel", () => {
  test("flight to goa next weekend", () => {
    const t = parseTravel("flight to goa next weekend", REF);
    expect(t.destination).toBe("Goa");
    expect(t.start?.getDay()).toBe(6);
    expect(t.end?.getDay()).toBe(0);
  });
  test("range", () => {
    const t = parseTravel("trip to tokyo 12-15 oct", REF);
    expect(t.destination).toBe("Tokyo");
    expect(t.start?.getDate()).toBe(12);
    expect(t.end?.getDate()).toBe(15);
  });
  test("origin", () => {
    const t = parseTravel("train from mumbai to pune tomorrow", REF);
    expect(t.origin).toBe("Mumbai");
    expect(t.destination).toBe("Pune");
  });
  test("multi-word", () => expect(parseTravel("trip to new york", REF).destination).toBe("New York"));
  test("no destination", () => expect(parseTravel("flight", REF).destination).toBeNull());
});

describe("poll", () => {
  test("pizza or burgers for friday?", () => {
    const p = parsePoll("pizza or burgers for friday?");
    expect(p.options).toEqual(["Pizza", "Burgers"]);
    expect(p.title).toBe("Pizza or burgers for friday?");
  });
  test("stem from question words", () => {
    const p = parsePoll("should we get pizza or burgers");
    expect(p.options).toEqual(["Pizza", "Burgers"]);
    expect(p.title).toBe("Should we get?");
  });
  test("colon stem", () => {
    const p = parsePoll("lunch: thai, sushi or tacos");
    expect(p.title).toBe("Lunch?");
    expect(p.options).toEqual(["Thai", "Sushi", "Tacos"]);
  });
  test("vs", () => expect(parsePoll("tabs vs spaces").options).toEqual(["Tabs", "Spaces"]));
  test("no options", () => expect(parsePoll("pizza").options).toEqual([]));
});

describe("contact", () => {
  test("rahul 98200 12345 rahul@mail.com", () => {
    const c = parseContact("rahul 98200 12345 rahul@mail.com");
    expect(c).toEqual({ name: "Rahul", phone: "98200 12345", email: "rahul@mail.com", initials: "R" });
  });
  test("+91", () => expect(parseContact("anna sharma +91 98765 43210").phone).toBe("+91 98765 43210"));
  test("initials", () => expect(parseContact("anna sharma a@b.co").initials).toBe("AS"));
  test("email only", () => expect(parseContact("sam@x.io").name).toBe(""));
  test("save prefix", () => expect(parseContact("save priya 9820012345").name).toBe("Priya"));
});

describe("link", () => {
  test("https://vercel.com/blog check later", () => {
    const l = parseLink("https://vercel.com/blog check later");
    expect(l.domain).toBe("vercel.com");
    expect(l.monogram).toBe("V");
    expect(l.note).toBe("Check later");
  });
  test("www", () => expect(parseLink("www.example.org").domain).toBe("example.org"));
  test("bare domain", () => expect(parseLink("read linear.app/method").url).toBe("https://linear.app/method"));
  test("trailing punctuation", () => expect(parseLink("see https://a.dev/x.").url).toBe("https://a.dev/x"));
  test("no url", () => expect(parseLink("nothing here").url).toBeNull());
});

describe("note", () => {
  test("single line", () =>
    expect(parseNote("thinking about moving to a smaller place").title).toBe("Thinking about moving to a smaller place"));
  test("multi line", () => expect(parseNote("idea\nbuild a thing")).toEqual({ title: "Idea", body: "build a thing" }));
  test("sentences", () =>
    expect(parseNote("Big day today. Shipped the thing and it went well").body).toBe("Shipped the thing and it went well"));
  test("empty", () => expect(parseNote("").title).toBe(""));
  test("trims", () => expect(parseNote("  hello   world ").title).toBe("Hello world"));
});

import { parseCountdown } from "@/lib/parse/countdown";
import { dayShift, formatIn, parseTimezone, wallTimeToInstant } from "@/lib/parse/timezone";
import { parseRandom, rollRandom } from "@/lib/parse/random";
import { parseGoal } from "@/lib/parse/goal";
import { parseAppointment } from "@/lib/parse/appointment";
import { parseInsurance } from "@/lib/parse/insurance";
import { parseDocuments } from "@/lib/parse/documents";
import { parsePrice } from "@/lib/parse/price";
import { parseEligibility } from "@/lib/parse/eligibility";
import { medicarePrice } from "@/lib/prices";
import { TESTS } from "@/lib/parse/appointment";
import { labfinderUrl, mapQuery, parseFindLab } from "@/lib/parse/findlab";
import { parseSymptoms, TOPICS } from "@/lib/parse/symptoms";
import { formatCardNumber, formatExpiry, luhn, parsePayment } from "@/lib/parse/payment";

describe("countdown", () => {
  test("days until christmas", () => expect(parseCountdown("days until christmas", REF)).toMatchObject({ title: "Christmas", days: 94 }));
  test("holiday already passed rolls to next year", () =>
    expect(parseCountdown("halloween", new Date(2026, 10, 5)).date?.getFullYear()).toBe(2027));
  test("dated event", () => {
    const c = parseCountdown("how many days till my birthday on dec 12", REF);
    expect(c.days).toBe(81);
    expect(c.title).toBe("My birthday");
  });
  test("tomorrow", () => expect(parseCountdown("countdown to launch tomorrow", REF).days).toBe(1));
  test("nothing", () => expect(parseCountdown("countdown", REF).days).toBeNull());
});

describe("timezone", () => {
  const at = new Date(Date.UTC(2026, 0, 15, 12, 0)); // January: no DST in the US
  test("3pm pst in ist", () => {
    const tz = parseTimezone("3pm pst in ist", at);
    expect(tz.from.tz).toBe("America/Los_Angeles");
    expect(tz.to?.tz).toBe("Asia/Kolkata");
    expect(formatIn("America/Los_Angeles", tz.instant!)).toBe("3:00 PM");
    expect(formatIn("Asia/Kolkata", tz.instant!)).toBe("4:30 AM");
    expect(dayShift("America/Los_Angeles", "Asia/Kolkata", tz.instant!)).toBe(1);
  });
  test("time in tokyo is now, local → tokyo", () => {
    const tz = parseTimezone("what time is it in tokyo", at);
    expect(tz.isNow).toBe(true);
    expect(tz.to?.label).toBe("Tokyo");
  });
  test("single zone after a time is the source", () => expect(parseTimezone("9am london", at).from.label).toBe("London"));
  test("24h clock", () => expect(formatIn("Europe/Paris", parseTimezone("14:30 paris to new york", at).instant!)).toBe("2:30 PM"));
  test("DST-aware wall time", () => {
    const summer = new Date(Date.UTC(2026, 6, 1, 12));
    expect(formatIn("America/New_York", wallTimeToInstant("America/New_York", 9, 0, summer))).toBe("9:00 AM");
  });
});

describe("random", () => {
  test("2d6", () => expect(parseRandom("roll 2d6")).toEqual({ kind: "dice", count: 2, sides: 6 }));
  test("a die", () => expect(parseRandom("roll a die")).toEqual({ kind: "dice", count: 1, sides: 6 }));
  test("coin", () => expect(parseRandom("flip a coin")).toEqual({ kind: "coin" }));
  test("range", () => expect(parseRandom("random number 1-100")).toEqual({ kind: "number", min: 1, max: 100 }));
  test("pick", () =>
    expect(parseRandom("pick one: tacos, sushi or pizza")).toEqual({ kind: "pick", options: ["Tacos", "Sushi", "Pizza"] }));
  test("rolls stay in range", () => {
    const rolls = Array.from({ length: 200 }, () => Number(rollRandom({ kind: "dice", count: 1, sides: 6 })[0]));
    expect(Math.min(...rolls)).toBeGreaterThanOrEqual(1);
    expect(Math.max(...rolls)).toBeLessThanOrEqual(6);
  });
});

describe("goal", () => {
  test("read 12 books this year, 4 done", () =>
    expect(parseGoal("read 12 books this year, 4 done")).toMatchObject({ current: 4, target: 12, unit: "books" }));
  test("x of y", () => expect(parseGoal("4 of 10 workouts")).toMatchObject({ current: 4, target: 10 }));
  test("slash", () => expect(parseGoal("pages 120/300")).toMatchObject({ current: 120, target: 300 }));
  test("money with k", () => expect(parseGoal("save 50k for a trip, saved 12k")).toMatchObject({ current: 12000, target: 50000 }));
  test("no target", () => expect(parseGoal("learn piano").target).toBeNull());
});

describe("appointment", () => {
  test("test, day, time, zip", () => {
    const a = parseAppointment("book a cbc test friday 9am near 10007", REF);
    expect(a).toMatchObject({ test: "Complete blood count (CBC)", hasTime: true, zip: "10007", fasting: false });
    expect(a.date?.getDay()).toBe(5);
  });
  test("fasting + self pay", () =>
    expect(parseAppointment("lipid panel tomorrow self pay", REF)).toMatchObject({
      test: "Lipid panel",
      fasting: true,
      payment: "self_pay",
    }));
  test("without insurance is self pay", () => expect(parseAppointment("blood work without insurance", REF).payment).toBe("self_pay"));
  test("insurance + place", () =>
    expect(parseAppointment("mri in brooklyn with insurance", REF)).toMatchObject({
      test: "MRI",
      imaging: true,
      place: "Brooklyn",
      payment: "insurance",
    }));
  test("unknown test falls back to text", () => expect(parseAppointment("book a strep test", REF).test).toBe("Strep test"));
  test("company + address + zip", () =>
    expect(parseAppointment("book cbc at labcorp 139 centre st 10013 friday 9am", REF)).toMatchObject({
      company: "Labcorp",
      address: "139 Centre St",
      zip: "10013",
    }));
  test("unknown company after at", () =>
    expect(parseAppointment("blood test at city diagnostics tomorrow", REF).company).toBe("City Diagnostics"));
  test("no test yet", () => expect(parseAppointment("book an appointment", REF).test).toBeNull());
});

describe("payment", () => {
  test("self pay with amount", () =>
    expect(parsePayment("self pay $95 for cbc")).toMatchObject({ mode: "self_pay", amount: 95, test: "Complete blood count (CBC)" }));
  test("pay with insurance", () => expect(parsePayment("pay with my insurance").mode).toBe("insurance"));
  test("card formatting", () => {
    expect(formatCardNumber("4242424242424242")).toBe("4242 4242 4242 4242");
    expect(formatCardNumber("378282246310005")).toBe("3782 822463 10005");
    expect(formatExpiry("1230")).toBe("12 / 30");
  });
  test("luhn", () => {
    expect(luhn("4242424242424242")).toBe(true);
    expect(luhn("4242424242424241")).toBe(false);
  });
});

describe("insurance", () => {
  test("carrier + member id + group", () =>
    expect(parseInsurance("aetna member id w123456789 group 00123")).toMatchObject({
      carrier: "Aetna",
      memberId: "W123456789",
      group: "00123",
    }));
  test("bare id", () => expect(parseInsurance("bcbs XYZ987654").memberId).toBe("XYZ987654"));
  test("holder name", () =>
    expect(parseInsurance("cigna policy holder jane doe")).toMatchObject({ holder: "Jane Doe", relationship: "other" }));
  test("spouse", () => expect(parseInsurance("my wife's united healthcare").relationship).toBe("spouse"));
  test("zip is not an id", () => expect(parseInsurance("insurance 10013").memberId).toBeNull());
});

describe("documents", () => {
  test("id only", () => expect(parseDocuments("upload id")).toEqual({ id: true, script: false }));
  test("script only", () => expect(parseDocuments("upload doctor's order")).toEqual({ id: false, script: true }));
  test("generic shows both", () => expect(parseDocuments("upload documents")).toEqual({ id: true, script: true }));
});

describe("symptoms", () => {
  test("tired → anemia, thyroid, vitamins", () => {
    const d = parseSymptoms("always tired");
    expect(d.topics.map((t) => t.id)).toEqual(["fatigue"]);
    expect(d.tests.map((t) => t.name)).toContain("Thyroid panel");
  });
  test("several topics merge without duplicates", () => {
    const names = parseSymptoms("tired and always cold").tests.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
  });
  test("emergency", () => expect(parseSymptoms("chest pain and sweating")).toMatchObject({ emergency: true, crisis: false }));
  test("crisis", () => expect(parseSymptoms("i want to die").crisis).toBe(true));
  test("every suggested test opens the right booking", () => {
    for (const t of TOPICS.flatMap((x) => x.tests)) expect(parseAppointment(`book a ${t.name.toLowerCase()}`).test).toBe(t.name);
  });
});

describe("find a lab", () => {
  test("company + zip", () => expect(parseFindLab("labcorp near 10016")).toMatchObject({ company: "Labcorp", zip: "10016", test: null }));
  test("near me is not a place", () => expect(parseFindLab("lab near me").place).toBeNull());
  test("test + area + day", () => {
    const d = parseFindLab("where can i get an mri in brooklyn on saturday");
    expect(d).toMatchObject({ test: "MRI", imaging: true, place: "Brooklyn", day: "Saturday" });
    expect(mapQuery(d, "Brooklyn")).toBe("MRI imaging center near Brooklyn open Saturday");
  });
  test("labfinder link", () => {
    expect(labfinderUrl("Labcorp", "10016")).toBe("https://www.labfinder.com/labcompany/labcorp-diagnostics/?zip=10016");
    expect(labfinderUrl(null, "10016")).toBe("https://www.labfinder.com/");
  });
});

describe("price", () => {
  test("one test", () => {
    const [t] = parsePrice("how much is a cbc").tests;
    expect(t.name).toBe("Complete blood count (CBC)");
    expect(t.range).toEqual([29, 29]);
    expect(t.medicare).toEqual({ amount: 7.77, codes: ["85025"], note: null });
  });
  test("two tests total", () => expect(parsePrice("cbc and a1c price").total).toEqual([64, 68]));
  test("no self-pay price, Medicare rate instead", () => {
    const [t] = parsePrice("mri cost").tests;
    expect(t.range).toBeNull();
    expect(t.medicare?.amount).toBe(195.4);
  });
  test("every catalog test has a Medicare rate", () => {
    for (const t of TESTS) expect(medicarePrice(t.name), t.name).not.toBeNull();
  });
  test("multi-code and multi-unit tests add up", () => {
    expect(medicarePrice("Thyroid panel")?.amount).toBe(25.82);
    expect(medicarePrice("Flu test")?.amount).toBe(33.1);
    expect(medicarePrice("Allergy panel")?.amount).toBe(52.2);
  });
  test("Medicare total when self-pay is missing", () => expect(parsePrice("mri and x-ray cost").medicareTotal).toBe(228.47));
  test("blood work dropped when specific", () =>
    expect(parsePrice("blood work and lipid panel cost").tests.map((t) => t.name)).toEqual(["Lipid panel"]));
});

describe("eligibility", () => {
  test("carrier, space-split member ID and test", () => {
    const d = parseEligibility("check my aetna eligibility W2847 19302 for a lipid panel");
    expect(d.carrier?.name).toBe("Aetna");
    expect(d.memberId).toBe("W2847 19302");
    expect(d.tests).toEqual(["Lipid panel"]);
  });
  test("nothing to read", () => {
    expect(parseEligibility("insurance eligibility")).toEqual({ carrier: null, otherCarrier: null, memberId: null, holder: null, tests: [] });
  });
  test("Anthem tile and a long numeric ID", () => {
    const d = parseEligibility("anthem eligibility 123456789");
    expect(d.carrier?.name).toBe("Anthem");
    expect(d.memberId).toBe("123456789");
  });
  test("a1c is a test, not an ID", () => {
    const d = parseEligibility("a1c eligibility");
    expect(d.memberId).toBeNull();
    expect(d.tests).toEqual(["Hemoglobin A1c"]);
  });
  test("a ZIP is not an ID", () => expect(parseEligibility("eligibility 10016").memberId).toBeNull());
  test("a short word before a ZIP is not an ID", () => {
    expect(parseEligibility("check eligibility in 10016").memberId).toBeNull();
    expect(parseEligibility("am I covered for a cbc 10016").memberId).toBeNull();
  });
  test("a ZIP after the ID isn't glued onto it", () => {
    expect(parseEligibility("eligibility W2847 19302 10016").memberId).toBe("W2847 19302");
  });
  test("imaging isn't a lab test for this card", () => {
    expect(parseEligibility("am I covered for an MRI").tests).toEqual([]);
    expect(parseEligibility("am I covered for an mri and a cbc").tests).toEqual(["Complete blood count (CBC)"]);
  });
  test("an insurer without a tile falls back to the Insurance card's list", () => {
    const d = parseEligibility("oxford eligibility");
    expect(d.carrier).toBeNull();
    expect(d.otherCarrier).toBe("Oxford");
    expect(parseEligibility("aetna eligibility").otherCarrier).toBeNull();
  });
});
