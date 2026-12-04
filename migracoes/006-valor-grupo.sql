-- O valor numa célula mesclada entre pedidos (#180695 e #180696, Chomps
-- 04/12/2026: 46,99 para os dois). Sem isto, o pedido que atravessa o dia
-- voltava com 46,99 cada um, e a soma com a compra única nunca fechava.
ALTER TABLE pendentes ADD COLUMN valor_grupo TEXT;   -- pode ser nulo
