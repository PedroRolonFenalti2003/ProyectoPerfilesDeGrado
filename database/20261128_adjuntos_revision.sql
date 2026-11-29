-- Entrega 2: adjunto opcional (Word o PDF, hasta 4 MB) en cada dictamen. Tabla aparte para no cargar bytea al consultar revisiones. Idempotente.
CREATE TABLE IF NOT EXISTS titulacion.adjuntos_revision (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  revision_id uuid NOT NULL UNIQUE REFERENCES titulacion.revisiones(id) ON DELETE CASCADE,
  nombre_archivo text NOT NULL,
  mime_type varchar(120) NOT NULL,
  tamano_bytes integer NOT NULL CHECK (tamano_bytes > 0 AND tamano_bytes <= 4194304),
  hash_archivo varchar(64) NOT NULL,
  contenido_archivo bytea NOT NULL,
  subido_por_usuario_id uuid NOT NULL REFERENCES titulacion.usuarios(id),
  subido_en timestamptz NOT NULL DEFAULT now()
);
