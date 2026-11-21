-- Copia de historial. El DDL real corre de forma idempotente en ensureRegistrationSchema() (server/index.js).
CREATE TABLE IF NOT EXISTS titulacion.configuracion_sistema (
  clave varchar(80) PRIMARY KEY,
  valor jsonb NOT NULL,
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_por_usuario_id uuid REFERENCES titulacion.usuarios(id) ON DELETE SET NULL
);

ALTER TABLE titulacion.usuarios
  ADD COLUMN IF NOT EXISTS registro_solicitado_en timestamptz,
  ADD COLUMN IF NOT EXISTS registro_rechazado_en timestamptz;

UPDATE titulacion.usuarios u SET registro_solicitado_en = u.creado_en
WHERE u.registro_solicitado_en IS NULL
  AND EXISTS (SELECT 1 FROM titulacion.email_confirmation_tokens t WHERE t.usuario_id = u.id);
