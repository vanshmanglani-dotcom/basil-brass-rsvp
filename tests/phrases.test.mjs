import test from "node:test"; import assert from "node:assert";
import { ruleParse } from "../lib/parse.js";
const C = [
["Yes, I'll be there","yes",0],["Count me in!","yes",0],["I'd love to come","yes",0],["Would love to join!","yes",0],["Absolutely, see you then","yes",0],["Sure thing 👍","yes",0],
["Definitely attending with my wife","yes",1],["I'll come with my husband and our two kids","yes",3],["Yes, bringing 2 colleagues","yes",2],["Yes, plus one","yes",1],["yes +1","yes",1],
["We'll both be there","yes",1],["Me and my partner will attend","yes",1],["Two of us coming","yes",1],["Yes, party of 4","yes",3],["Coming alone","yes",0],["Yes but not bringing anyone","yes",0],
["Yes! I'm vegan and my wife is gluten free. She's coming too.","yes",1],["Will attend. Nut allergy.","yes",0],["Yes, I'm Jain","yes",0],
["No","no",0],["Sorry, can't make it","no",0],["Unfortunately I won't be able to attend","no",0],["I'll be travelling that week, so I'll have to skip","no",0],["Not this time, thanks","no",0],
["I'd love to but I'm out of town","no",0],["Regretfully decline","no",0],["Can't come but my colleague Ravi will","no",0],["Nope","no",0],
["Maybe","maybe",0],["Let me check and get back","maybe",0],["Not sure yet","maybe",0],["Probably yes","maybe",0],["I'll try to make it","maybe",0],["Tentatively yes","maybe",0],
["What's the dress code?","unclear",0],["Where is the venue?","unclear",0],["","unclear",0],["asdfgh","unclear",0],
["Please stop emailing me","stop",0],["Unsubscribe","stop",0],["Remove me from this list","stop",0],["Leave me alone","stop",0],
];
test("43 real-world reply phrasings", () => { let bad=[]; for (const [t,exp,plus] of C){ const r=ruleParse(t); const got = r.stop_emails && exp==="stop" ? "stop" : r.intent; const okI = exp==="stop" ? r.stop_emails : got===exp; const okP = r.plus_ones===plus; if(!okI||!okP) bad.push(`${t} → ${got} +${r.plus_ones}`); }
  assert.deepEqual(bad, []); });
import { cleanReply } from "../lib/parse.js";
test("HTML entities and curly quotes", () => {
  assert.equal(ruleParse(cleanReply("Yes! I&#39;ll be there with my wife. She is vegetarian.")).plus_ones, 1);
  assert.equal(ruleParse("I\u2019ll be there").intent, "yes");
  assert.equal(ruleParse("Sorry, I can\u2019t make it").intent, "no");
  assert.equal(cleanReply("<div>Yes, coming&nbsp;+1</div><div class=gmail_quote>On Mon, X wrote:</div>").split("\n")[0].trim(), "Yes, coming +1");
});
test("quoted history is removed in every format", () => {
  const flat = "   Yes! I\u2019ll be there with my wife. She\u2019s vegetarian.      On Sat, Dec 12, 2026 12:21 PM, Basil &amp; Brass Events &lt;x@y.co&gt; wrote:  Hi, You&#39;re invited. 1. Are you coming? (yes / no) Ref: EV-RT2/G001 ";
  const r = ruleParse(cleanReply(flat)); assert.equal(r.intent, "yes"); assert.equal(r.plus_ones, 1); assert.deepEqual(r.dietary.map((d) => d.label), ["vegetarian"]);
  const html = '<div dir="ltr">No, sorry, can\u2019t make it</div><br><div class="gmail_quote"><div>On Mon wrote:</div><blockquote>Are you coming? (yes / no)</blockquote></div>';
  assert.equal(ruleParse(cleanReply(html)).intent, "no");
  const outlook = "Count me in +1<div id=divRplyFwdMsg><b>From:</b> Basil<br><b>Sent:</b> Monday</div>Are you coming? yes/no";
  assert.equal(ruleParse(cleanReply(outlook)).plus_ones, 1);
});
