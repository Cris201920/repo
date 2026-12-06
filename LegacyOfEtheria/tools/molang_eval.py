"""Avaliador Molang mínimo (só para prévias): números, 'strings', query.*/q.*, math.*, variable.*, ?:, ??, && || ! == != < > <= >= + - * /.
Uso: f = compile_molang("math.sin(query.anim_time * 90) * 3"); f(ctx) com ctx = {"anim_time": t, "is_on_ground": 1, "property": {...}, ...}."""
import math, re

TOK = re.compile(r"\s*(?:(\d+\.\d*|\.\d+|\d+)|('[^']*')|([A-Za-z_][\w\.]*)|(\?\?|&&|\|\||==|!=|<=|>=|[-+*/()?:,<>!]))")

def tokenize(s):
    out, i = [], 0
    s = s.strip()
    while i < len(s):
        m = TOK.match(s, i)
        if not m or m.end() == i:
            if s[i:].strip() == "": break
            raise SyntaxError(f"molang: token inválido em {s[i:i+20]!r}")
        i = m.end()
        num, st, ident, op = m.groups()
        if num is not None: out.append(("n", float(num)))
        elif st is not None: out.append(("s", st[1:-1]))
        elif ident is not None: out.append(("i", ident.lower()))
        else: out.append(("o", op))
    out.append(("e", None))
    return out

D2R = math.pi / 180
MATH = {
    "math.sin": lambda a: math.sin(a * D2R), "math.cos": lambda a: math.cos(a * D2R),
    "math.abs": abs, "math.clamp": lambda v, lo, hi: max(lo, min(hi, v)), "math.lerp": lambda a, b, t: a + (b - a) * t,
    "math.min": min, "math.max": max, "math.pow": lambda a, b: math.pow(a, b), "math.sqrt": lambda a: math.sqrt(max(0, a)),
    "math.floor": math.floor, "math.ceil": math.ceil, "math.round": round, "math.trunc": math.trunc,
    "math.mod": lambda a, b: math.fmod(a, b), "math.exp": math.exp, "math.pi": math.pi,
    "math.atan2": lambda y, x: math.degrees(math.atan2(y, x)), "math.asin": lambda a: math.degrees(math.asin(max(-1, min(1, a)))),
    "math.acos": lambda a: math.degrees(math.acos(max(-1, min(1, a)))), "math.sign": lambda a: (a > 0) - (a < 0),
    "math.lerprotate": lambda a, b, t: a + (b - a) * t, "math.hermite_blend": lambda t: 3 * t * t - 2 * t * t * t,
}

class P:
    def __init__(self, toks): self.t = toks; self.i = 0
    def peek(self): return self.t[self.i]
    def take(self): tok = self.t[self.i]; self.i += 1; return tok
    def expect(self, op):
        tok = self.take()
        if tok != ("o", op): raise SyntaxError(f"molang: esperado {op}, veio {tok}")
    def expr(self):
        c = self.coalesce()
        if self.peek() == ("o", "?"):
            self.take(); a = self.expr()
            if self.peek() == ("o", ":"):
                self.take(); b = self.expr()
            else: b = lambda ctx: 0.0
            return lambda ctx, c=c, a=a, b=b: a(ctx) if truth(c(ctx)) else b(ctx)
        return c
    def coalesce(self):
        l = self.orr()
        while self.peek() == ("o", "??"):
            self.take(); r = self.orr(); l = (lambda ctx, l=l, r=r: (lambda v: r(ctx) if v is None else v)(l(ctx)))
        return l
    def orr(self):
        l = self.andd()
        while self.peek() == ("o", "||"):
            self.take(); r = self.andd(); l = (lambda ctx, l=l, r=r: 1.0 if (truth(l(ctx)) or truth(r(ctx))) else 0.0)
        return l
    def andd(self):
        l = self.eq()
        while self.peek() == ("o", "&&"):
            self.take(); r = self.eq(); l = (lambda ctx, l=l, r=r: 1.0 if (truth(l(ctx)) and truth(r(ctx))) else 0.0)
        return l
    def eq(self):
        l = self.cmp()
        while self.peek() in (("o", "=="), ("o", "!=")):
            op = self.take()[1]; r = self.cmp()
            l = (lambda ctx, l=l, r=r: 1.0 if l(ctx) == r(ctx) else 0.0) if op == "==" else (lambda ctx, l=l, r=r: 1.0 if l(ctx) != r(ctx) else 0.0)
        return l
    def cmp(self):
        l = self.add()
        while self.peek() in (("o", "<"), ("o", ">"), ("o", "<="), ("o", ">=")):
            op = self.take()[1]; r = self.add()
            f = {"<": lambda a, b: a < b, ">": lambda a, b: a > b, "<=": lambda a, b: a <= b, ">=": lambda a, b: a >= b}[op]
            l = (lambda ctx, l=l, r=r, f=f: 1.0 if f(num(l(ctx)), num(r(ctx))) else 0.0)
        return l
    def add(self):
        l = self.mul()
        while self.peek() in (("o", "+"), ("o", "-")):
            op = self.take()[1]; r = self.mul()
            l = (lambda ctx, l=l, r=r: num(l(ctx)) + num(r(ctx))) if op == "+" else (lambda ctx, l=l, r=r: num(l(ctx)) - num(r(ctx)))
        return l
    def mul(self):
        l = self.unary()
        while self.peek() in (("o", "*"), ("o", "/")):
            op = self.take()[1]; r = self.unary()
            l = (lambda ctx, l=l, r=r: num(l(ctx)) * num(r(ctx))) if op == "*" else (lambda ctx, l=l, r=r: (lambda d: num(l(ctx)) / d if d else 0.0)(num(r(ctx))))
        return l
    def unary(self):
        tok = self.peek()
        if tok == ("o", "-"): self.take(); a = self.unary(); return lambda ctx, a=a: -num(a(ctx))
        if tok == ("o", "+"): self.take(); return self.unary()
        if tok == ("o", "!"): self.take(); a = self.unary(); return lambda ctx, a=a: 0.0 if truth(a(ctx)) else 1.0
        return self.atom()
    def atom(self):
        k, v = self.take()
        if k == "n": return lambda ctx, v=v: v
        if k == "s": return lambda ctx, v=v: v
        if (k, v) == ("o", "("):
            e = self.expr(); self.expect(")"); return e
        if k == "i":
            name = v.replace("q.", "query.", 1) if v.startswith("q.") else v
            name = name.replace("v.", "variable.", 1) if name.startswith("v.") else name
            args = None
            if self.peek() == ("o", "("):
                self.take(); args = []
                if self.peek() != ("o", ")"):
                    args.append(self.expr())
                    while self.peek() == ("o", ","): self.take(); args.append(self.expr())
                self.expect(")")
            if name in MATH:
                fn = MATH[name]
                if not callable(fn): return lambda ctx, fn=fn: fn
                return lambda ctx, fn=fn, args=args: float(fn(*[num(a(ctx)) for a in (args or [])]))
            if name.startswith("query."):
                q = name[6:]
                if q == "property":
                    return lambda ctx, args=args: ctx.get("property", {}).get(args[0](ctx), 0)
                return lambda ctx, q=q: ctx.get(q, 0.0)
            if name.startswith("variable."):
                return lambda ctx, n=name[9:]: ctx.get("variable", {}).get(n, 0.0)
            if name in ("true",): return lambda ctx: 1.0
            if name in ("false",): return lambda ctx: 0.0
            if name.startswith("temp.") or name.startswith("t."): return lambda ctx: 0.0
            raise SyntaxError(f"molang: identificador desconhecido {name}")
        raise SyntaxError(f"molang: token inesperado {k} {v}")

def truth(x): return bool(x) if not isinstance(x, str) else x != ""
def num(x):
    if isinstance(x, bool): return 1.0 if x else 0.0
    if isinstance(x, (int, float)): return float(x)
    return 0.0

_CACHE = {}
def compile_molang(s):
    if isinstance(s, (int, float)): return lambda ctx, s=s: float(s)
    if s in _CACHE: return _CACHE[s]
    p = P(tokenize(s)); f = p.expr()
    if p.peek()[0] != "e": raise SyntaxError(f"molang: sobra em {s[:80]}")
    _CACHE[s] = f
    return f

def ev(s, ctx): return num(compile_molang(s)(ctx))

if __name__ == "__main__":
    ctx = {"anim_time": 0.5, "is_on_ground": 1.0, "property": {"etheria:tier": 3}}
    print(ev("math.sin(query.anim_time * 180) * 2 + (query.is_on_ground ? 10 : 20) + query.property('etheria:tier')", ctx))
