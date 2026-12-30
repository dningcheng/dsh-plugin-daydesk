import Decimal from "decimal.js";
const D = Decimal.clone({ precision: 40 });
function check(x) {
  if (!x.isFinite() || Math.abs(x.e) > 1000) throw new RangeError("range");
  return x;
}
// A bare percentage after + or - applies to the running subtotal.
export function calculate(source) {
  if (source.length > 512) throw new RangeError("range");
  const tokens =
    source
      .replace(/[０-９（）％＋－．＊／]/g, (c) => c.normalize("NFKC"))
      .replace(/[×x]/g, "*")
      .replaceAll("÷", "/")
      .replaceAll("−", "-")
      .match(
        /(?:[0-9]+[.]?[0-9]*|[.][0-9]+)(?:[eE][+-]?[0-9]{1,4})?|sqrt|pi|\S/g,
      ) || [];
  let i = 0;
  function take(token) {
    if (tokens[i] !== token) return false;
    i++;
    return true;
  }
  function factor() {
    const negative = take("-");
    let value;
    if (take("(")) {
      value = sum();
      if (!take(")")) throw new Error("syntax");
    } else if (take("√") || take("sqrt")) {
      const arg = factor().value;
      if (arg.lt(0)) throw new Error("root");
      value = arg.sqrt();
    } else if (take("π") || take("pi"))
      value = new D("3.141592653589793238462643383279502884197");
    else {
      const token = tokens[i++];
      if (!token || !/[0-9]/.test(token)) throw new Error("syntax");
      value = check(new D(token));
    }
    while (take("²")) value = check(value.times(value));
    const percent = take("%");
    if (percent) value = value.div(100);
    return { value: negative ? value.neg() : value, percent };
  }
  function product() {
    let left = factor();
    while (["*", "/", "(", "π", "√", "pi", "sqrt"].includes(tokens[i])) {
      const divide = take("/");
      if (!divide) take("*");
      const right = factor().value;
      if (divide && right.isZero()) throw new Error("zero");
      left = {
        value: check(divide ? left.value.div(right) : left.value.times(right)),
        percent: false,
      };
    }
    return left;
  }
  function sum() {
    let total = product().value;
    while (tokens[i] === "+" || tokens[i] === "-") {
      const subtract = tokens[i++] === "-";
      const { value, percent } = product();
      const delta = percent ? total.times(value) : value;
      total = check(subtract ? total.minus(delta) : total.plus(delta));
    }
    return total;
  }
  const result = sum();
  if (i !== tokens.length) throw new Error("syntax");
  return check(result).toSignificantDigits(32).toString();
}
export function quick(mode, a, b) {
  if (
    ![a, b].every(
      (s) => /^-?(?:[0-9]+[.]?[0-9]*|[.][0-9]+)$/.test(s) && s.length <= 18,
    )
  )
    throw new Error("invalid");
  const x = new D(a),
    y = new D(b);
  if (mode === "change") {
    if (x.isZero()) throw new Error("zero");
    return [
      y.minus(x).div(x.abs()).times(100).toFixed(2) + "%",
      y.minus(x).toString(),
    ];
  }
  if (x.lt(0) || x.dp() > 2) throw new Error("amount");
  if (mode === "discount") {
    if (y.lt(0) || y.gt(10)) throw new Error("discount");
    const price = x.times(y).div(10).toDecimalPlaces(2);
    return [price.toFixed(2), x.minus(price).toFixed(2)];
  }
  if (!y.isInteger() || y.lt(1) || y.gt(9999)) throw new Error("people");
  const cents = x.times(100),
    base = cents.divToInt(y);
  return [base.div(100).toFixed(2), cents.mod(y).toNumber()];
}
