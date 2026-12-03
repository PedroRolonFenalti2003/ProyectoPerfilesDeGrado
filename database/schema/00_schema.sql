--
-- PostgreSQL database dump
--


-- Dumped from database version 18.7 (3190d2f)
-- Dumped by pg_dump version 18.6

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: titulacion; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA titulacion;


--
-- Name: estado_observacion; Type: TYPE; Schema: titulacion; Owner: -
--

CREATE TYPE titulacion.estado_observacion AS ENUM (
    'ABIERTA',
    'RESPONDIDA',
    'CERRADA'
);


--
-- Name: estado_revision; Type: TYPE; Schema: titulacion; Owner: -
--

CREATE TYPE titulacion.estado_revision AS ENUM (
    'PENDIENTE',
    'OBSERVADO',
    'APROBADO',
    'RECHAZADO'
);


--
-- Name: tipo_asignacion; Type: TYPE; Schema: titulacion; Owner: -
--

CREATE TYPE titulacion.tipo_asignacion AS ENUM (
    'TUTOR',
    'REVISOR_1',
    'REVISOR_2',
    'DAAP'
);


--
-- Name: tipo_decision_institucional; Type: TYPE; Schema: titulacion; Owner: -
--

CREATE TYPE titulacion.tipo_decision_institucional AS ENUM (
    'APROBADO',
    'OBSERVADO',
    'RECHAZADO'
);


--
-- Name: encolar_notificacion_push(); Type: FUNCTION; Schema: titulacion; Owner: -
--

CREATE FUNCTION titulacion.encolar_notificacion_push() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  INSERT INTO titulacion.entregas_notificaciones_push (notificacion_id, suscripcion_id)
  SELECT NEW.id, id FROM titulacion.suscripciones_push
  WHERE usuario_id = NEW.usuario_id AND activa
  ON CONFLICT (notificacion_id, suscripcion_id) DO NOTHING;
  RETURN NEW;
END;
$$;


--
-- Name: fn_actualizar_fecha_modificacion(); Type: FUNCTION; Schema: titulacion; Owner: -
--

CREATE FUNCTION titulacion.fn_actualizar_fecha_modificacion() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  NEW.actualizado_en := now();
  RETURN NEW;
END;
$$;


--
-- Name: fn_aplicar_historial_estado(); Type: FUNCTION; Schema: titulacion; Owner: -
--

CREATE FUNCTION titulacion.fn_aplicar_historial_estado() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  UPDATE titulacion.proyectos
  SET estado_actual_id = NEW.estado_nuevo_id,
      fase_actual_id = COALESCE(NEW.fase_nueva_id, fase_actual_id)
  WHERE id = NEW.proyecto_id;
  RETURN NEW;
END;
$$;


--
-- Name: fn_generar_codigo_proyecto(); Type: FUNCTION; Schema: titulacion; Owner: -
--

CREATE FUNCTION titulacion.fn_generar_codigo_proyecto() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.codigo_seguimiento IS NULL OR btrim(NEW.codigo_seguimiento) = '' THEN
    NEW.codigo_seguimiento := format(
      'TIT-%s-%s',
      to_char(current_date, 'YYYY'),
      lpad(nextval('titulacion.seq_codigo_proyecto')::text, 6, '0')
    );
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: fn_validar_revision_asignacion(); Type: FUNCTION; Schema: titulacion; Owner: -
--

CREATE FUNCTION titulacion.fn_validar_revision_asignacion() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  v_proyecto_documento uuid;
  v_proyecto_asignacion uuid;
BEGIN
  SELECT d.proyecto_id INTO v_proyecto_documento
  FROM titulacion.rondas_revision rr
  JOIN titulacion.versiones_documento vd ON vd.id = rr.version_documento_id
  JOIN titulacion.documentos d ON d.id = vd.documento_id
  WHERE rr.id = NEW.ronda_revision_id;

  SELECT proyecto_id INTO v_proyecto_asignacion
  FROM titulacion.asignaciones_proyecto
  WHERE id = NEW.asignacion_proyecto_id;

  IF v_proyecto_documento IS NULL OR v_proyecto_documento <> v_proyecto_asignacion THEN
    RAISE EXCEPTION 'La asignación no corresponde al proyecto de la ronda de revisión';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: fn_validar_rol_activo_sesion(); Type: FUNCTION; Schema: titulacion; Owner: -
--

CREATE FUNCTION titulacion.fn_validar_rol_activo_sesion() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM titulacion.usuario_roles ur
    WHERE ur.usuario_id = NEW.usuario_id
      AND ur.rol_id = NEW.rol_activo_id
      AND ur.activo
  ) THEN
    RAISE EXCEPTION 'El rol activo no está asignado a este usuario';
  END IF;
  RETURN NEW;
END;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: adjuntos_revision; Type: TABLE; Schema: titulacion; Owner: -
--

CREATE TABLE titulacion.adjuntos_revision (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    revision_id uuid NOT NULL,
    nombre_archivo text NOT NULL,
    mime_type character varying(120) NOT NULL,
    tamano_bytes integer NOT NULL,
    hash_archivo character varying(64) NOT NULL,
    contenido_archivo bytea NOT NULL,
    subido_por_usuario_id uuid NOT NULL,
    subido_en timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT adjuntos_revision_tamano_bytes_check CHECK (((tamano_bytes > 0) AND (tamano_bytes <= 4194304)))
);


--
-- Name: anulaciones_proyecto; Type: TABLE; Schema: titulacion; Owner: -
--

CREATE TABLE titulacion.anulaciones_proyecto (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proyecto_id uuid NOT NULL,
    solicitado_por_usuario_id uuid,
    autorizado_por_usuario_id uuid NOT NULL,
    motivo character varying(160) NOT NULL,
    detalle text NOT NULL,
    anulado_en timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: aprobaciones; Type: TABLE; Schema: titulacion; Owner: -
--

CREATE TABLE titulacion.aprobaciones (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    formulario_id uuid NOT NULL,
    aprobador_usuario_id uuid NOT NULL,
    rol_aprobador_id uuid NOT NULL,
    decision titulacion.tipo_decision_institucional NOT NULL,
    comentario text,
    decidida_en timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: asignaciones_proyecto; Type: TABLE; Schema: titulacion; Owner: -
--

CREATE TABLE titulacion.asignaciones_proyecto (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proyecto_id uuid NOT NULL,
    docente_id uuid NOT NULL,
    tipo titulacion.tipo_asignacion NOT NULL,
    asignado_por_usuario_id uuid NOT NULL,
    fecha_asignacion timestamp with time zone DEFAULT now() NOT NULL,
    fecha_limite timestamp with time zone,
    fecha_fin timestamp with time zone,
    activo boolean DEFAULT true NOT NULL,
    motivo_cambio text,
    respondida_en timestamp with time zone,
    CONSTRAINT ck_asignaciones_fechas CHECK ((((fecha_fin IS NULL) OR (fecha_fin >= fecha_asignacion)) AND ((fecha_limite IS NULL) OR (fecha_limite >= fecha_asignacion))))
);


--
-- Name: auditoria; Type: TABLE; Schema: titulacion; Owner: -
--

CREATE TABLE titulacion.auditoria (
    id bigint NOT NULL,
    usuario_id uuid,
    rol_activo_id uuid,
    sesion_id uuid,
    proyecto_id uuid,
    accion character varying(100) NOT NULL,
    entidad character varying(80) NOT NULL,
    entidad_id uuid,
    detalle jsonb DEFAULT '{}'::jsonb NOT NULL,
    ip_origen inet,
    registrada_en timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: auditoria_id_seq; Type: SEQUENCE; Schema: titulacion; Owner: -
--

ALTER TABLE titulacion.auditoria ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME titulacion.auditoria_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: carreras; Type: TABLE; Schema: titulacion; Owner: -
--

CREATE TABLE titulacion.carreras (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    codigo character varying(30) NOT NULL,
    nombre character varying(160) NOT NULL,
    activa boolean DEFAULT true NOT NULL,
    creado_en timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: cola_correos_notificacion; Type: TABLE; Schema: titulacion; Owner: -
--

CREATE TABLE titulacion.cola_correos_notificacion (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    notificacion_id uuid NOT NULL,
    destinatario character varying(255) NOT NULL,
    tipo character varying(80) NOT NULL,
    asunto character varying(255) NOT NULL,
    cuerpo text NOT NULL,
    estado character varying(20) DEFAULT 'PENDIENTE'::character varying NOT NULL,
    intentos integer DEFAULT 0 NOT NULL,
    ultimo_intento_en timestamp with time zone,
    enviado_en timestamp with time zone,
    error_ultimo_intento text,
    creado_en timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT cola_correos_notificacion_estado_check CHECK (((estado)::text = ANY (ARRAY[('PENDIENTE'::character varying)::text, ('ENVIADO'::character varying)::text, ('ERROR'::character varying)::text, ('CANCELADO'::character varying)::text]))),
    CONSTRAINT cola_correos_notificacion_intentos_check CHECK ((intentos >= 0))
);


--
-- Name: configuracion_sistema; Type: TABLE; Schema: titulacion; Owner: -
--

CREATE TABLE titulacion.configuracion_sistema (
    clave character varying(80) NOT NULL,
    valor jsonb NOT NULL,
    actualizado_en timestamp with time zone DEFAULT now() NOT NULL,
    actualizado_por_usuario_id uuid
);


--
-- Name: defensas_programadas; Type: TABLE; Schema: titulacion; Owner: -
--

CREATE TABLE titulacion.defensas_programadas (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proyecto_id uuid NOT NULL,
    tipo character varying(20) NOT NULL,
    fecha_hora timestamp with time zone NOT NULL,
    lugar text NOT NULL,
    programada_por_usuario_id uuid NOT NULL,
    programada_en timestamp with time zone DEFAULT now() NOT NULL,
    actualizada_en timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT defensas_programadas_lugar_check CHECK ((length(btrim(lugar)) >= 3)),
    CONSTRAINT defensas_programadas_tipo_check CHECK (((tipo)::text = ANY ((ARRAY['PRIVADA'::character varying, 'PUBLICA'::character varying])::text[])))
);


--
-- Name: docentes; Type: TABLE; Schema: titulacion; Owner: -
--

CREATE TABLE titulacion.docentes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    usuario_id uuid NOT NULL,
    carrera_id uuid,
    codigo_docente character varying(40),
    especialidad character varying(200),
    activo boolean DEFAULT true NOT NULL,
    creado_en timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: documentos; Type: TABLE; Schema: titulacion; Owner: -
--

CREATE TABLE titulacion.documentos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proyecto_id uuid NOT NULL,
    fase_id uuid NOT NULL,
    nombre character varying(250) NOT NULL,
    tipo_documento character varying(80) NOT NULL,
    es_publico boolean DEFAULT false NOT NULL,
    creado_por_usuario_id uuid NOT NULL,
    creado_en timestamp with time zone DEFAULT now() NOT NULL,
    activo boolean DEFAULT true NOT NULL
);


--
-- Name: email_confirmation_tokens; Type: TABLE; Schema: titulacion; Owner: -
--

CREATE TABLE titulacion.email_confirmation_tokens (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    usuario_id uuid NOT NULL,
    token_hash character varying(128) NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    usado_en timestamp with time zone,
    creado_en timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: entregas_notificaciones_push; Type: TABLE; Schema: titulacion; Owner: -
--

CREATE TABLE titulacion.entregas_notificaciones_push (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    notificacion_id uuid NOT NULL,
    suscripcion_id uuid NOT NULL,
    estado character varying(20) DEFAULT 'PENDIENTE'::character varying NOT NULL,
    intentos integer DEFAULT 0 NOT NULL,
    disponible_desde timestamp with time zone DEFAULT now() NOT NULL,
    enviado_en timestamp with time zone,
    ultimo_error text,
    creado_en timestamp with time zone DEFAULT now() NOT NULL,
    actualizada_en timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT entregas_notificaciones_push_estado_check CHECK (((estado)::text = ANY ((ARRAY['PENDIENTE'::character varying, 'PROCESANDO'::character varying, 'ENVIADO'::character varying, 'ERROR'::character varying, 'CANCELADO'::character varying])::text[]))),
    CONSTRAINT entregas_notificaciones_push_intentos_check CHECK ((intentos >= 0))
);


--
-- Name: estados_proyecto; Type: TABLE; Schema: titulacion; Owner: -
--

CREATE TABLE titulacion.estados_proyecto (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    codigo character varying(50) NOT NULL,
    nombre character varying(120) NOT NULL,
    descripcion text NOT NULL,
    es_final boolean DEFAULT false NOT NULL,
    permite_edicion_estudiante boolean DEFAULT false NOT NULL,
    color_referencial character varying(20)
);


--
-- Name: estudiantes; Type: TABLE; Schema: titulacion; Owner: -
--

CREATE TABLE titulacion.estudiantes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    usuario_id uuid NOT NULL,
    carrera_id uuid NOT NULL,
    registro_universitario character varying(40),
    activo boolean DEFAULT true NOT NULL,
    creado_en timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: fases; Type: TABLE; Schema: titulacion; Owner: -
--

CREATE TABLE titulacion.fases (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    codigo character varying(40) NOT NULL,
    nombre character varying(120) NOT NULL,
    orden smallint NOT NULL,
    descripcion text NOT NULL,
    activa boolean DEFAULT true NOT NULL,
    CONSTRAINT ck_fases_orden CHECK ((orden > 0))
);


--
-- Name: formularios_proyecto; Type: TABLE; Schema: titulacion; Owner: -
--

CREATE TABLE titulacion.formularios_proyecto (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proyecto_id uuid NOT NULL,
    tipo_formulario_id uuid NOT NULL,
    fase_id uuid NOT NULL,
    codigo_emision character varying(80) NOT NULL,
    numero_emision integer DEFAULT 1 NOT NULL,
    emitido_por_usuario_id uuid NOT NULL,
    fecha_emision timestamp with time zone DEFAULT now() NOT NULL,
    ruta_archivo text NOT NULL,
    vigente boolean DEFAULT true NOT NULL,
    anulado_en timestamp with time zone,
    observacion_anulacion text,
    CONSTRAINT ck_formulario_anulacion CHECK (((vigente AND (anulado_en IS NULL) AND (observacion_anulacion IS NULL)) OR ((NOT vigente) AND (anulado_en IS NOT NULL) AND (observacion_anulacion IS NOT NULL)))),
    CONSTRAINT ck_formulario_numero CHECK ((numero_emision > 0))
);


--
-- Name: gestiones; Type: TABLE; Schema: titulacion; Owner: -
--

CREATE TABLE titulacion.gestiones (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    carrera_id uuid NOT NULL,
    codigo character varying(30) NOT NULL,
    nombre character varying(100) NOT NULL,
    fecha_inicio date NOT NULL,
    fecha_fin date NOT NULL,
    activa boolean DEFAULT true NOT NULL,
    CONSTRAINT ck_gestiones_fechas CHECK ((fecha_fin >= fecha_inicio))
);


--
-- Name: historial_estados; Type: TABLE; Schema: titulacion; Owner: -
--

CREATE TABLE titulacion.historial_estados (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proyecto_id uuid NOT NULL,
    estado_anterior_id uuid,
    estado_nuevo_id uuid NOT NULL,
    fase_anterior_id uuid,
    fase_nueva_id uuid,
    cambiado_por_usuario_id uuid NOT NULL,
    motivo text NOT NULL,
    cambiado_en timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: modalidades_titulacion; Type: TABLE; Schema: titulacion; Owner: -
--

CREATE TABLE titulacion.modalidades_titulacion (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    carrera_id uuid NOT NULL,
    codigo character varying(40) NOT NULL,
    nombre character varying(160) NOT NULL,
    descripcion text,
    activa boolean DEFAULT true NOT NULL
);


--
-- Name: notificaciones; Type: TABLE; Schema: titulacion; Owner: -
--

CREATE TABLE titulacion.notificaciones (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    usuario_id uuid NOT NULL,
    proyecto_id uuid,
    tipo character varying(60) NOT NULL,
    titulo character varying(180) NOT NULL,
    mensaje text NOT NULL,
    enlace text,
    leida_en timestamp with time zone,
    creada_en timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: objetivos_especificos; Type: TABLE; Schema: titulacion; Owner: -
--

CREATE TABLE titulacion.objetivos_especificos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proyecto_id uuid NOT NULL,
    numero smallint NOT NULL,
    descripcion text NOT NULL,
    creado_en timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_objetivo_descripcion CHECK ((length(TRIM(BOTH FROM descripcion)) >= 10)),
    CONSTRAINT ck_objetivo_numero CHECK ((numero > 0))
);


--
-- Name: observaciones; Type: TABLE; Schema: titulacion; Owner: -
--

CREATE TABLE titulacion.observaciones (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    revision_id uuid NOT NULL,
    numero smallint NOT NULL,
    detalle text NOT NULL,
    estado titulacion.estado_observacion DEFAULT 'ABIERTA'::titulacion.estado_observacion NOT NULL,
    respuesta_estudiante text,
    respondida_por_usuario_id uuid,
    respondida_en timestamp with time zone,
    cerrada_por_usuario_id uuid,
    cerrada_en timestamp with time zone,
    version_documento_respuesta_id uuid,
    CONSTRAINT ck_observacion_numero CHECK ((numero > 0)),
    CONSTRAINT ck_observacion_respuesta CHECK ((((estado = 'ABIERTA'::titulacion.estado_observacion) AND (respuesta_estudiante IS NULL) AND (respondida_en IS NULL)) OR ((estado = ANY (ARRAY['RESPONDIDA'::titulacion.estado_observacion, 'CERRADA'::titulacion.estado_observacion])) AND (respuesta_estudiante IS NOT NULL) AND (respondida_en IS NOT NULL))))
);


--
-- Name: password_reset_tokens; Type: TABLE; Schema: titulacion; Owner: -
--

CREATE TABLE titulacion.password_reset_tokens (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    usuario_id uuid NOT NULL,
    token_hash character varying(128) NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    usado_en timestamp with time zone,
    creado_en timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: permisos; Type: TABLE; Schema: titulacion; Owner: -
--

CREATE TABLE titulacion.permisos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    codigo character varying(80) NOT NULL,
    nombre character varying(120) NOT NULL,
    descripcion text NOT NULL,
    creado_en timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_permisos_codigo CHECK (((codigo)::text = upper((codigo)::text)))
);


--
-- Name: proyecto_estudiantes; Type: TABLE; Schema: titulacion; Owner: -
--

CREATE TABLE titulacion.proyecto_estudiantes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proyecto_id uuid NOT NULL,
    estudiante_id uuid NOT NULL,
    es_responsable_principal boolean DEFAULT false NOT NULL,
    participa_desde timestamp with time zone DEFAULT now() NOT NULL,
    participa_hasta timestamp with time zone,
    activo boolean DEFAULT true NOT NULL,
    CONSTRAINT ck_proyecto_estudiantes_fechas CHECK (((participa_hasta IS NULL) OR (participa_hasta >= participa_desde)))
);


--
-- Name: proyectos; Type: TABLE; Schema: titulacion; Owner: -
--

CREATE TABLE titulacion.proyectos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    codigo_seguimiento character varying(40) NOT NULL,
    gestion_id uuid NOT NULL,
    modalidad_id uuid NOT NULL,
    fase_actual_id uuid NOT NULL,
    estado_actual_id uuid NOT NULL,
    titulo_tentativo character varying(500) NOT NULL,
    descripcion text NOT NULL,
    objetivo_general text NOT NULL,
    creado_por_usuario_id uuid NOT NULL,
    registrado_en timestamp with time zone DEFAULT now() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT now() NOT NULL,
    programa_academico character varying(100),
    integrantes_declarados jsonb DEFAULT '[]'::jsonb NOT NULL,
    direccion_contacto text,
    telefono_fijo character varying(50),
    correo_contacto character varying(320),
    celular_contacto character varying(50),
    alcance_trabajo text,
    tiene_tutor boolean,
    tutor_nombre_declarado text,
    tutor_lugar_trabajo text,
    tutor_correo_declarado character varying(320),
    tutor_celular_declarado character varying(50),
    CONSTRAINT ck_proyectos_descripcion CHECK ((length(TRIM(BOTH FROM descripcion)) >= 20)),
    CONSTRAINT ck_proyectos_objetivo CHECK ((length(TRIM(BOTH FROM objetivo_general)) >= 10)),
    CONSTRAINT ck_proyectos_titulo CHECK ((length(TRIM(BOTH FROM titulo_tentativo)) >= 10)),
    CONSTRAINT proyectos_programa_academico_valido CHECK (((programa_academico IS NULL) OR ((programa_academico)::text = ANY ((ARRAY['Ingenieria de Sistemas Informaticos'::character varying, 'Tecnico Superior en Desarrollo de Video Juegos'::character varying])::text[]))))
);


--
-- Name: revisiones; Type: TABLE; Schema: titulacion; Owner: -
--

CREATE TABLE titulacion.revisiones (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    ronda_revision_id uuid NOT NULL,
    asignacion_proyecto_id uuid NOT NULL,
    decision titulacion.estado_revision DEFAULT 'PENDIENTE'::titulacion.estado_revision NOT NULL,
    comentario_general text,
    decidida_en timestamp with time zone,
    criterios_formato jsonb DEFAULT '[]'::jsonb NOT NULL,
    criterios_fondo jsonb DEFAULT '[]'::jsonb NOT NULL,
    CONSTRAINT ck_revision_decision_fecha CHECK ((((decision = 'PENDIENTE'::titulacion.estado_revision) AND (decidida_en IS NULL)) OR ((decision <> 'PENDIENTE'::titulacion.estado_revision) AND (decidida_en IS NOT NULL))))
);


--
-- Name: rol_permisos; Type: TABLE; Schema: titulacion; Owner: -
--

CREATE TABLE titulacion.rol_permisos (
    rol_id uuid NOT NULL,
    permiso_id uuid NOT NULL,
    otorgado_en timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: roles; Type: TABLE; Schema: titulacion; Owner: -
--

CREATE TABLE titulacion.roles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    codigo character varying(40) NOT NULL,
    nombre character varying(100) NOT NULL,
    descripcion text NOT NULL,
    activo boolean DEFAULT true NOT NULL,
    creado_en timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_roles_codigo CHECK (((codigo)::text = upper((codigo)::text)))
);


--
-- Name: rondas_revision; Type: TABLE; Schema: titulacion; Owner: -
--

CREATE TABLE titulacion.rondas_revision (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    version_documento_id uuid NOT NULL,
    fase_id uuid NOT NULL,
    numero_ronda smallint NOT NULL,
    solicitada_por_usuario_id uuid NOT NULL,
    fecha_solicitud timestamp with time zone DEFAULT now() NOT NULL,
    fecha_limite timestamp with time zone,
    cerrada_en timestamp with time zone,
    es_daap boolean DEFAULT false NOT NULL,
    habilitar_con_defensa boolean DEFAULT false NOT NULL,
    CONSTRAINT ck_ronda_fechas CHECK ((fecha_limite >= fecha_solicitud)),
    CONSTRAINT ck_ronda_numero CHECK ((numero_ronda > 0))
);


--
-- Name: seq_codigo_proyecto; Type: SEQUENCE; Schema: titulacion; Owner: -
--

CREATE SEQUENCE titulacion.seq_codigo_proyecto
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: sesiones_usuario; Type: TABLE; Schema: titulacion; Owner: -
--

CREATE TABLE titulacion.sesiones_usuario (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    usuario_id uuid NOT NULL,
    rol_activo_id uuid NOT NULL,
    token_hash text NOT NULL,
    ip_origen inet,
    agente_usuario text,
    iniciada_en timestamp with time zone DEFAULT now() NOT NULL,
    expira_en timestamp with time zone NOT NULL,
    cerrada_en timestamp with time zone,
    persistente boolean DEFAULT true NOT NULL,
    push_endpoint text,
    CONSTRAINT ck_sesiones_cierre CHECK (((cerrada_en IS NULL) OR (cerrada_en >= iniciada_en))),
    CONSTRAINT ck_sesiones_fechas CHECK ((expira_en > iniciada_en))
);


--
-- Name: suscripciones_push; Type: TABLE; Schema: titulacion; Owner: -
--

CREATE TABLE titulacion.suscripciones_push (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    usuario_id uuid NOT NULL,
    endpoint text NOT NULL,
    clave_p256dh text NOT NULL,
    clave_auth text NOT NULL,
    agente_usuario text,
    activa boolean DEFAULT true NOT NULL,
    creada_en timestamp with time zone DEFAULT now() NOT NULL,
    actualizada_en timestamp with time zone DEFAULT now() NOT NULL,
    ultimo_envio_exitoso_en timestamp with time zone,
    ultimo_error text
);


--
-- Name: tipos_formulario; Type: TABLE; Schema: titulacion; Owner: -
--

CREATE TABLE titulacion.tipos_formulario (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    codigo character varying(10) NOT NULL,
    nombre character varying(160) NOT NULL,
    descripcion text NOT NULL,
    fase_id uuid,
    activo boolean DEFAULT true NOT NULL
);


--
-- Name: usuario_roles; Type: TABLE; Schema: titulacion; Owner: -
--

CREATE TABLE titulacion.usuario_roles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    usuario_id uuid NOT NULL,
    rol_id uuid NOT NULL,
    activo boolean DEFAULT true NOT NULL,
    asignado_en timestamp with time zone DEFAULT now() NOT NULL,
    retirado_en timestamp with time zone,
    asignado_por_usuario_id uuid,
    CONSTRAINT ck_usuario_roles_retiro CHECK (((activo AND (retirado_en IS NULL)) OR ((NOT activo) AND (retirado_en IS NOT NULL))))
);


--
-- Name: usuarios; Type: TABLE; Schema: titulacion; Owner: -
--

CREATE TABLE titulacion.usuarios (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    nombres character varying(120) NOT NULL,
    apellidos character varying(120) NOT NULL,
    correo character varying(180) NOT NULL,
    password_hash text NOT NULL,
    telefono character varying(30),
    activo boolean DEFAULT true NOT NULL,
    ultimo_acceso_en timestamp with time zone,
    creado_en timestamp with time zone DEFAULT now() NOT NULL,
    actualizado_en timestamp with time zone DEFAULT now() NOT NULL,
    email_confirmado_en timestamp with time zone,
    registro_solicitado_en timestamp with time zone,
    registro_rechazado_en timestamp with time zone,
    notificaciones_vistas_en timestamp with time zone,
    CONSTRAINT ck_usuarios_correo CHECK (((correo)::text = lower((correo)::text)))
);


--
-- Name: versiones_documento; Type: TABLE; Schema: titulacion; Owner: -
--

CREATE TABLE titulacion.versiones_documento (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    documento_id uuid NOT NULL,
    numero_version integer NOT NULL,
    nombre_archivo character varying(300) NOT NULL,
    ruta_archivo text NOT NULL,
    mime_type character varying(120) NOT NULL,
    tamano_bytes bigint NOT NULL,
    hash_archivo character varying(128),
    subido_por_usuario_id uuid NOT NULL,
    subida_en timestamp with time zone DEFAULT now() NOT NULL,
    comentario_entrega text,
    contenido_archivo bytea,
    CONSTRAINT ck_version_numero CHECK ((numero_version > 0)),
    CONSTRAINT ck_version_tamano CHECK ((tamano_bytes > 0))
);


--
-- Name: COLUMN versiones_documento.contenido_archivo; Type: COMMENT; Schema: titulacion; Owner: -
--

COMMENT ON COLUMN titulacion.versiones_documento.contenido_archivo IS 'Contenido binario persistente del documento, disponible desde los despliegues serverless.';


--
-- Name: vw_seguimiento_publico; Type: VIEW; Schema: titulacion; Owner: -
--

CREATE VIEW titulacion.vw_seguimiento_publico AS
 SELECT p.codigo_seguimiento,
    p.titulo_tentativo AS titulo,
    ep.nombre AS estado_actual,
    f.nombre AS fase_actual,
    p.actualizado_en AS ultima_actualizacion,
        CASE
            WHEN (EXISTS ( SELECT 1
               FROM (((titulacion.rondas_revision rr
                 JOIN titulacion.versiones_documento vd ON ((vd.id = rr.version_documento_id)))
                 JOIN titulacion.documentos d ON ((d.id = vd.documento_id)))
                 JOIN titulacion.revisiones r ON ((r.ronda_revision_id = rr.id)))
              WHERE ((d.proyecto_id = p.id) AND (r.decision = 'PENDIENTE'::titulacion.estado_revision)))) THEN 'Pendiente de revisión técnica'::text
            ELSE 'Consultar detalle con autenticación'::text
        END AS siguiente_accion
   FROM ((titulacion.proyectos p
     JOIN titulacion.estados_proyecto ep ON ((ep.id = p.estado_actual_id)))
     JOIN titulacion.fases f ON ((f.id = p.fase_actual_id)));


--
-- Name: adjuntos_revision adjuntos_revision_pkey; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.adjuntos_revision
    ADD CONSTRAINT adjuntos_revision_pkey PRIMARY KEY (id);


--
-- Name: adjuntos_revision adjuntos_revision_revision_id_key; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.adjuntos_revision
    ADD CONSTRAINT adjuntos_revision_revision_id_key UNIQUE (revision_id);


--
-- Name: anulaciones_proyecto anulaciones_proyecto_pkey; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.anulaciones_proyecto
    ADD CONSTRAINT anulaciones_proyecto_pkey PRIMARY KEY (id);


--
-- Name: anulaciones_proyecto anulaciones_proyecto_proyecto_id_key; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.anulaciones_proyecto
    ADD CONSTRAINT anulaciones_proyecto_proyecto_id_key UNIQUE (proyecto_id);


--
-- Name: aprobaciones aprobaciones_pkey; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.aprobaciones
    ADD CONSTRAINT aprobaciones_pkey PRIMARY KEY (id);


--
-- Name: asignaciones_proyecto asignaciones_proyecto_pkey; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.asignaciones_proyecto
    ADD CONSTRAINT asignaciones_proyecto_pkey PRIMARY KEY (id);


--
-- Name: auditoria auditoria_pkey; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.auditoria
    ADD CONSTRAINT auditoria_pkey PRIMARY KEY (id);


--
-- Name: carreras carreras_codigo_key; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.carreras
    ADD CONSTRAINT carreras_codigo_key UNIQUE (codigo);


--
-- Name: carreras carreras_nombre_key; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.carreras
    ADD CONSTRAINT carreras_nombre_key UNIQUE (nombre);


--
-- Name: carreras carreras_pkey; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.carreras
    ADD CONSTRAINT carreras_pkey PRIMARY KEY (id);


--
-- Name: cola_correos_notificacion cola_correos_notificacion_notificacion_id_key; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.cola_correos_notificacion
    ADD CONSTRAINT cola_correos_notificacion_notificacion_id_key UNIQUE (notificacion_id);


--
-- Name: cola_correos_notificacion cola_correos_notificacion_pkey; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.cola_correos_notificacion
    ADD CONSTRAINT cola_correos_notificacion_pkey PRIMARY KEY (id);


--
-- Name: configuracion_sistema configuracion_sistema_pkey; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.configuracion_sistema
    ADD CONSTRAINT configuracion_sistema_pkey PRIMARY KEY (clave);


--
-- Name: defensas_programadas defensas_programadas_pkey; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.defensas_programadas
    ADD CONSTRAINT defensas_programadas_pkey PRIMARY KEY (id);


--
-- Name: defensas_programadas defensas_programadas_proyecto_id_tipo_key; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.defensas_programadas
    ADD CONSTRAINT defensas_programadas_proyecto_id_tipo_key UNIQUE (proyecto_id, tipo);


--
-- Name: docentes docentes_codigo_docente_key; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.docentes
    ADD CONSTRAINT docentes_codigo_docente_key UNIQUE (codigo_docente);


--
-- Name: docentes docentes_pkey; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.docentes
    ADD CONSTRAINT docentes_pkey PRIMARY KEY (id);


--
-- Name: docentes docentes_usuario_id_key; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.docentes
    ADD CONSTRAINT docentes_usuario_id_key UNIQUE (usuario_id);


--
-- Name: documentos documentos_pkey; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.documentos
    ADD CONSTRAINT documentos_pkey PRIMARY KEY (id);


--
-- Name: email_confirmation_tokens email_confirmation_tokens_pkey; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.email_confirmation_tokens
    ADD CONSTRAINT email_confirmation_tokens_pkey PRIMARY KEY (id);


--
-- Name: email_confirmation_tokens email_confirmation_tokens_token_hash_key; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.email_confirmation_tokens
    ADD CONSTRAINT email_confirmation_tokens_token_hash_key UNIQUE (token_hash);


--
-- Name: entregas_notificaciones_push entregas_notificaciones_push_notificacion_id_suscripcion_id_key; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.entregas_notificaciones_push
    ADD CONSTRAINT entregas_notificaciones_push_notificacion_id_suscripcion_id_key UNIQUE (notificacion_id, suscripcion_id);


--
-- Name: entregas_notificaciones_push entregas_notificaciones_push_pkey; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.entregas_notificaciones_push
    ADD CONSTRAINT entregas_notificaciones_push_pkey PRIMARY KEY (id);


--
-- Name: estados_proyecto estados_proyecto_codigo_key; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.estados_proyecto
    ADD CONSTRAINT estados_proyecto_codigo_key UNIQUE (codigo);


--
-- Name: estados_proyecto estados_proyecto_pkey; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.estados_proyecto
    ADD CONSTRAINT estados_proyecto_pkey PRIMARY KEY (id);


--
-- Name: estudiantes estudiantes_pkey; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.estudiantes
    ADD CONSTRAINT estudiantes_pkey PRIMARY KEY (id);


--
-- Name: estudiantes estudiantes_registro_universitario_key; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.estudiantes
    ADD CONSTRAINT estudiantes_registro_universitario_key UNIQUE (registro_universitario);


--
-- Name: estudiantes estudiantes_usuario_id_key; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.estudiantes
    ADD CONSTRAINT estudiantes_usuario_id_key UNIQUE (usuario_id);


--
-- Name: fases fases_codigo_key; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.fases
    ADD CONSTRAINT fases_codigo_key UNIQUE (codigo);


--
-- Name: fases fases_orden_key; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.fases
    ADD CONSTRAINT fases_orden_key UNIQUE (orden);


--
-- Name: fases fases_pkey; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.fases
    ADD CONSTRAINT fases_pkey PRIMARY KEY (id);


--
-- Name: formularios_proyecto formularios_proyecto_codigo_emision_key; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.formularios_proyecto
    ADD CONSTRAINT formularios_proyecto_codigo_emision_key UNIQUE (codigo_emision);


--
-- Name: formularios_proyecto formularios_proyecto_pkey; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.formularios_proyecto
    ADD CONSTRAINT formularios_proyecto_pkey PRIMARY KEY (id);


--
-- Name: formularios_proyecto formularios_proyecto_ruta_archivo_key; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.formularios_proyecto
    ADD CONSTRAINT formularios_proyecto_ruta_archivo_key UNIQUE (ruta_archivo);


--
-- Name: gestiones gestiones_pkey; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.gestiones
    ADD CONSTRAINT gestiones_pkey PRIMARY KEY (id);


--
-- Name: historial_estados historial_estados_pkey; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.historial_estados
    ADD CONSTRAINT historial_estados_pkey PRIMARY KEY (id);


--
-- Name: modalidades_titulacion modalidades_titulacion_pkey; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.modalidades_titulacion
    ADD CONSTRAINT modalidades_titulacion_pkey PRIMARY KEY (id);


--
-- Name: notificaciones notificaciones_pkey; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.notificaciones
    ADD CONSTRAINT notificaciones_pkey PRIMARY KEY (id);


--
-- Name: objetivos_especificos objetivos_especificos_pkey; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.objetivos_especificos
    ADD CONSTRAINT objetivos_especificos_pkey PRIMARY KEY (id);


--
-- Name: observaciones observaciones_pkey; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.observaciones
    ADD CONSTRAINT observaciones_pkey PRIMARY KEY (id);


--
-- Name: password_reset_tokens password_reset_tokens_pkey; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.password_reset_tokens
    ADD CONSTRAINT password_reset_tokens_pkey PRIMARY KEY (id);


--
-- Name: password_reset_tokens password_reset_tokens_token_hash_key; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.password_reset_tokens
    ADD CONSTRAINT password_reset_tokens_token_hash_key UNIQUE (token_hash);


--
-- Name: permisos permisos_codigo_key; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.permisos
    ADD CONSTRAINT permisos_codigo_key UNIQUE (codigo);


--
-- Name: permisos permisos_pkey; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.permisos
    ADD CONSTRAINT permisos_pkey PRIMARY KEY (id);


--
-- Name: proyecto_estudiantes proyecto_estudiantes_pkey; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.proyecto_estudiantes
    ADD CONSTRAINT proyecto_estudiantes_pkey PRIMARY KEY (id);


--
-- Name: proyectos proyectos_codigo_seguimiento_key; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.proyectos
    ADD CONSTRAINT proyectos_codigo_seguimiento_key UNIQUE (codigo_seguimiento);


--
-- Name: proyectos proyectos_pkey; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.proyectos
    ADD CONSTRAINT proyectos_pkey PRIMARY KEY (id);


--
-- Name: revisiones revisiones_pkey; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.revisiones
    ADD CONSTRAINT revisiones_pkey PRIMARY KEY (id);


--
-- Name: rol_permisos rol_permisos_pkey; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.rol_permisos
    ADD CONSTRAINT rol_permisos_pkey PRIMARY KEY (rol_id, permiso_id);


--
-- Name: roles roles_codigo_key; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.roles
    ADD CONSTRAINT roles_codigo_key UNIQUE (codigo);


--
-- Name: roles roles_pkey; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.roles
    ADD CONSTRAINT roles_pkey PRIMARY KEY (id);


--
-- Name: rondas_revision rondas_revision_pkey; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.rondas_revision
    ADD CONSTRAINT rondas_revision_pkey PRIMARY KEY (id);


--
-- Name: sesiones_usuario sesiones_usuario_pkey; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.sesiones_usuario
    ADD CONSTRAINT sesiones_usuario_pkey PRIMARY KEY (id);


--
-- Name: sesiones_usuario sesiones_usuario_token_hash_key; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.sesiones_usuario
    ADD CONSTRAINT sesiones_usuario_token_hash_key UNIQUE (token_hash);


--
-- Name: suscripciones_push suscripciones_push_endpoint_key; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.suscripciones_push
    ADD CONSTRAINT suscripciones_push_endpoint_key UNIQUE (endpoint);


--
-- Name: suscripciones_push suscripciones_push_pkey; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.suscripciones_push
    ADD CONSTRAINT suscripciones_push_pkey PRIMARY KEY (id);


--
-- Name: tipos_formulario tipos_formulario_codigo_key; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.tipos_formulario
    ADD CONSTRAINT tipos_formulario_codigo_key UNIQUE (codigo);


--
-- Name: tipos_formulario tipos_formulario_pkey; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.tipos_formulario
    ADD CONSTRAINT tipos_formulario_pkey PRIMARY KEY (id);


--
-- Name: aprobaciones uq_aprobacion_formulario_rol; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.aprobaciones
    ADD CONSTRAINT uq_aprobacion_formulario_rol UNIQUE (formulario_id, rol_aprobador_id);


--
-- Name: formularios_proyecto uq_formulario_emision; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.formularios_proyecto
    ADD CONSTRAINT uq_formulario_emision UNIQUE (proyecto_id, tipo_formulario_id, numero_emision);


--
-- Name: gestiones uq_gestiones_carrera_codigo; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.gestiones
    ADD CONSTRAINT uq_gestiones_carrera_codigo UNIQUE (carrera_id, codigo);


--
-- Name: modalidades_titulacion uq_modalidad_carrera_codigo; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.modalidades_titulacion
    ADD CONSTRAINT uq_modalidad_carrera_codigo UNIQUE (carrera_id, codigo);


--
-- Name: objetivos_especificos uq_objetivo_numero; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.objetivos_especificos
    ADD CONSTRAINT uq_objetivo_numero UNIQUE (proyecto_id, numero);


--
-- Name: observaciones uq_observacion_revision_numero; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.observaciones
    ADD CONSTRAINT uq_observacion_revision_numero UNIQUE (revision_id, numero);


--
-- Name: proyecto_estudiantes uq_proyecto_estudiante; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.proyecto_estudiantes
    ADD CONSTRAINT uq_proyecto_estudiante UNIQUE (proyecto_id, estudiante_id);


--
-- Name: revisiones uq_revision_ronda_asignacion; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.revisiones
    ADD CONSTRAINT uq_revision_ronda_asignacion UNIQUE (ronda_revision_id, asignacion_proyecto_id);


--
-- Name: rondas_revision uq_ronda_version_numero; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.rondas_revision
    ADD CONSTRAINT uq_ronda_version_numero UNIQUE (version_documento_id, numero_ronda);


--
-- Name: usuario_roles uq_usuario_roles; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.usuario_roles
    ADD CONSTRAINT uq_usuario_roles UNIQUE (usuario_id, rol_id);


--
-- Name: versiones_documento uq_version_documento_numero; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.versiones_documento
    ADD CONSTRAINT uq_version_documento_numero UNIQUE (documento_id, numero_version);


--
-- Name: usuario_roles usuario_roles_pkey; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.usuario_roles
    ADD CONSTRAINT usuario_roles_pkey PRIMARY KEY (id);


--
-- Name: usuarios usuarios_correo_key; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.usuarios
    ADD CONSTRAINT usuarios_correo_key UNIQUE (correo);


--
-- Name: usuarios usuarios_pkey; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.usuarios
    ADD CONSTRAINT usuarios_pkey PRIMARY KEY (id);


--
-- Name: versiones_documento versiones_documento_pkey; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.versiones_documento
    ADD CONSTRAINT versiones_documento_pkey PRIMARY KEY (id);


--
-- Name: versiones_documento versiones_documento_ruta_archivo_key; Type: CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.versiones_documento
    ADD CONSTRAINT versiones_documento_ruta_archivo_key UNIQUE (ruta_archivo);


--
-- Name: ix_asignaciones_docente_vigente; Type: INDEX; Schema: titulacion; Owner: -
--

CREATE INDEX ix_asignaciones_docente_vigente ON titulacion.asignaciones_proyecto USING btree (docente_id, fecha_limite) WHERE activo;


--
-- Name: ix_auditoria_proyecto_fecha; Type: INDEX; Schema: titulacion; Owner: -
--

CREATE INDEX ix_auditoria_proyecto_fecha ON titulacion.auditoria USING btree (proyecto_id, registrada_en DESC);


--
-- Name: ix_auditoria_usuario_fecha; Type: INDEX; Schema: titulacion; Owner: -
--

CREATE INDEX ix_auditoria_usuario_fecha ON titulacion.auditoria USING btree (usuario_id, registrada_en DESC);


--
-- Name: ix_cola_correos_pendientes; Type: INDEX; Schema: titulacion; Owner: -
--

CREATE INDEX ix_cola_correos_pendientes ON titulacion.cola_correos_notificacion USING btree (creado_en) WHERE ((estado)::text = 'PENDIENTE'::text);


--
-- Name: ix_defensas_programadas_proyecto; Type: INDEX; Schema: titulacion; Owner: -
--

CREATE INDEX ix_defensas_programadas_proyecto ON titulacion.defensas_programadas USING btree (proyecto_id, tipo);


--
-- Name: ix_documentos_proyecto_fase; Type: INDEX; Schema: titulacion; Owner: -
--

CREATE INDEX ix_documentos_proyecto_fase ON titulacion.documentos USING btree (proyecto_id, fase_id);


--
-- Name: ix_email_confirmation_tokens_expiracion; Type: INDEX; Schema: titulacion; Owner: -
--

CREATE INDEX ix_email_confirmation_tokens_expiracion ON titulacion.email_confirmation_tokens USING btree (expires_at);


--
-- Name: ix_email_confirmation_tokens_usuario; Type: INDEX; Schema: titulacion; Owner: -
--

CREATE INDEX ix_email_confirmation_tokens_usuario ON titulacion.email_confirmation_tokens USING btree (usuario_id, creado_en DESC);


--
-- Name: ix_entregas_push_pendientes; Type: INDEX; Schema: titulacion; Owner: -
--

CREATE INDEX ix_entregas_push_pendientes ON titulacion.entregas_notificaciones_push USING btree (disponible_desde, creado_en) WHERE ((estado)::text = 'PENDIENTE'::text);


--
-- Name: ix_historial_estados_proyecto; Type: INDEX; Schema: titulacion; Owner: -
--

CREATE INDEX ix_historial_estados_proyecto ON titulacion.historial_estados USING btree (proyecto_id, cambiado_en DESC);


--
-- Name: ix_notificaciones_usuario_no_leidas; Type: INDEX; Schema: titulacion; Owner: -
--

CREATE INDEX ix_notificaciones_usuario_no_leidas ON titulacion.notificaciones USING btree (usuario_id, creada_en DESC) WHERE (leida_en IS NULL);


--
-- Name: ix_notificaciones_usuario_pendientes; Type: INDEX; Schema: titulacion; Owner: -
--

CREATE INDEX ix_notificaciones_usuario_pendientes ON titulacion.notificaciones USING btree (usuario_id, creada_en DESC) WHERE (leida_en IS NULL);


--
-- Name: ix_observaciones_version_respuesta; Type: INDEX; Schema: titulacion; Owner: -
--

CREATE INDEX ix_observaciones_version_respuesta ON titulacion.observaciones USING btree (version_documento_respuesta_id) WHERE (version_documento_respuesta_id IS NOT NULL);


--
-- Name: ix_password_reset_tokens_expiracion; Type: INDEX; Schema: titulacion; Owner: -
--

CREATE INDEX ix_password_reset_tokens_expiracion ON titulacion.password_reset_tokens USING btree (expires_at);


--
-- Name: ix_password_reset_tokens_usuario; Type: INDEX; Schema: titulacion; Owner: -
--

CREATE INDEX ix_password_reset_tokens_usuario ON titulacion.password_reset_tokens USING btree (usuario_id, creado_en DESC);


--
-- Name: ix_proyectos_gestion_estado; Type: INDEX; Schema: titulacion; Owner: -
--

CREATE INDEX ix_proyectos_gestion_estado ON titulacion.proyectos USING btree (gestion_id, estado_actual_id, fase_actual_id);


--
-- Name: ix_sesiones_usuario_activa; Type: INDEX; Schema: titulacion; Owner: -
--

CREATE INDEX ix_sesiones_usuario_activa ON titulacion.sesiones_usuario USING btree (usuario_id, rol_activo_id, expira_en) WHERE (cerrada_en IS NULL);


--
-- Name: ix_suscripciones_push_usuario_activas; Type: INDEX; Schema: titulacion; Owner: -
--

CREATE INDEX ix_suscripciones_push_usuario_activas ON titulacion.suscripciones_push USING btree (usuario_id, actualizada_en DESC) WHERE activa;


--
-- Name: uq_asignacion_tutor_pendiente; Type: INDEX; Schema: titulacion; Owner: -
--

CREATE UNIQUE INDEX uq_asignacion_tutor_pendiente ON titulacion.asignaciones_proyecto USING btree (proyecto_id) WHERE ((tipo = 'TUTOR'::titulacion.tipo_asignacion) AND (NOT activo) AND (fecha_fin IS NULL));


--
-- Name: uq_asignacion_vigente_por_tipo; Type: INDEX; Schema: titulacion; Owner: -
--

CREATE UNIQUE INDEX uq_asignacion_vigente_por_tipo ON titulacion.asignaciones_proyecto USING btree (proyecto_id, tipo) WHERE activo;


--
-- Name: uq_formulario_vigente_por_tipo; Type: INDEX; Schema: titulacion; Owner: -
--

CREATE UNIQUE INDEX uq_formulario_vigente_por_tipo ON titulacion.formularios_proyecto USING btree (proyecto_id, tipo_formulario_id) WHERE vigente;


--
-- Name: uq_proyecto_un_responsable_principal; Type: INDEX; Schema: titulacion; Owner: -
--

CREATE UNIQUE INDEX uq_proyecto_un_responsable_principal ON titulacion.proyecto_estudiantes USING btree (proyecto_id) WHERE (es_responsable_principal AND activo);


--
-- Name: notificaciones notificacion_push_encolada; Type: TRIGGER; Schema: titulacion; Owner: -
--

CREATE TRIGGER notificacion_push_encolada AFTER INSERT ON titulacion.notificaciones FOR EACH ROW EXECUTE FUNCTION titulacion.encolar_notificacion_push();


--
-- Name: historial_estados tg_historial_aplicar_estado; Type: TRIGGER; Schema: titulacion; Owner: -
--

CREATE TRIGGER tg_historial_aplicar_estado AFTER INSERT ON titulacion.historial_estados FOR EACH ROW EXECUTE FUNCTION titulacion.fn_aplicar_historial_estado();


--
-- Name: proyectos tg_proyectos_actualizado_en; Type: TRIGGER; Schema: titulacion; Owner: -
--

CREATE TRIGGER tg_proyectos_actualizado_en BEFORE UPDATE ON titulacion.proyectos FOR EACH ROW EXECUTE FUNCTION titulacion.fn_actualizar_fecha_modificacion();


--
-- Name: proyectos tg_proyectos_codigo; Type: TRIGGER; Schema: titulacion; Owner: -
--

CREATE TRIGGER tg_proyectos_codigo BEFORE INSERT ON titulacion.proyectos FOR EACH ROW EXECUTE FUNCTION titulacion.fn_generar_codigo_proyecto();


--
-- Name: revisiones tg_revisiones_validar_asignacion; Type: TRIGGER; Schema: titulacion; Owner: -
--

CREATE TRIGGER tg_revisiones_validar_asignacion BEFORE INSERT OR UPDATE OF ronda_revision_id, asignacion_proyecto_id ON titulacion.revisiones FOR EACH ROW EXECUTE FUNCTION titulacion.fn_validar_revision_asignacion();


--
-- Name: sesiones_usuario tg_sesiones_validar_rol; Type: TRIGGER; Schema: titulacion; Owner: -
--

CREATE TRIGGER tg_sesiones_validar_rol BEFORE INSERT OR UPDATE OF usuario_id, rol_activo_id ON titulacion.sesiones_usuario FOR EACH ROW EXECUTE FUNCTION titulacion.fn_validar_rol_activo_sesion();


--
-- Name: usuarios tg_usuarios_actualizado_en; Type: TRIGGER; Schema: titulacion; Owner: -
--

CREATE TRIGGER tg_usuarios_actualizado_en BEFORE UPDATE ON titulacion.usuarios FOR EACH ROW EXECUTE FUNCTION titulacion.fn_actualizar_fecha_modificacion();


--
-- Name: adjuntos_revision adjuntos_revision_revision_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.adjuntos_revision
    ADD CONSTRAINT adjuntos_revision_revision_id_fkey FOREIGN KEY (revision_id) REFERENCES titulacion.revisiones(id) ON DELETE CASCADE;


--
-- Name: adjuntos_revision adjuntos_revision_subido_por_usuario_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.adjuntos_revision
    ADD CONSTRAINT adjuntos_revision_subido_por_usuario_id_fkey FOREIGN KEY (subido_por_usuario_id) REFERENCES titulacion.usuarios(id);


--
-- Name: anulaciones_proyecto anulaciones_proyecto_autorizado_por_usuario_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.anulaciones_proyecto
    ADD CONSTRAINT anulaciones_proyecto_autorizado_por_usuario_id_fkey FOREIGN KEY (autorizado_por_usuario_id) REFERENCES titulacion.usuarios(id);


--
-- Name: anulaciones_proyecto anulaciones_proyecto_proyecto_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.anulaciones_proyecto
    ADD CONSTRAINT anulaciones_proyecto_proyecto_id_fkey FOREIGN KEY (proyecto_id) REFERENCES titulacion.proyectos(id);


--
-- Name: anulaciones_proyecto anulaciones_proyecto_solicitado_por_usuario_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.anulaciones_proyecto
    ADD CONSTRAINT anulaciones_proyecto_solicitado_por_usuario_id_fkey FOREIGN KEY (solicitado_por_usuario_id) REFERENCES titulacion.usuarios(id);


--
-- Name: aprobaciones aprobaciones_aprobador_usuario_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.aprobaciones
    ADD CONSTRAINT aprobaciones_aprobador_usuario_id_fkey FOREIGN KEY (aprobador_usuario_id) REFERENCES titulacion.usuarios(id);


--
-- Name: aprobaciones aprobaciones_formulario_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.aprobaciones
    ADD CONSTRAINT aprobaciones_formulario_id_fkey FOREIGN KEY (formulario_id) REFERENCES titulacion.formularios_proyecto(id);


--
-- Name: aprobaciones aprobaciones_rol_aprobador_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.aprobaciones
    ADD CONSTRAINT aprobaciones_rol_aprobador_id_fkey FOREIGN KEY (rol_aprobador_id) REFERENCES titulacion.roles(id);


--
-- Name: asignaciones_proyecto asignaciones_proyecto_asignado_por_usuario_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.asignaciones_proyecto
    ADD CONSTRAINT asignaciones_proyecto_asignado_por_usuario_id_fkey FOREIGN KEY (asignado_por_usuario_id) REFERENCES titulacion.usuarios(id);


--
-- Name: asignaciones_proyecto asignaciones_proyecto_docente_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.asignaciones_proyecto
    ADD CONSTRAINT asignaciones_proyecto_docente_id_fkey FOREIGN KEY (docente_id) REFERENCES titulacion.docentes(id);


--
-- Name: asignaciones_proyecto asignaciones_proyecto_proyecto_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.asignaciones_proyecto
    ADD CONSTRAINT asignaciones_proyecto_proyecto_id_fkey FOREIGN KEY (proyecto_id) REFERENCES titulacion.proyectos(id);


--
-- Name: auditoria auditoria_proyecto_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.auditoria
    ADD CONSTRAINT auditoria_proyecto_id_fkey FOREIGN KEY (proyecto_id) REFERENCES titulacion.proyectos(id);


--
-- Name: auditoria auditoria_rol_activo_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.auditoria
    ADD CONSTRAINT auditoria_rol_activo_id_fkey FOREIGN KEY (rol_activo_id) REFERENCES titulacion.roles(id);


--
-- Name: auditoria auditoria_sesion_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.auditoria
    ADD CONSTRAINT auditoria_sesion_id_fkey FOREIGN KEY (sesion_id) REFERENCES titulacion.sesiones_usuario(id);


--
-- Name: auditoria auditoria_usuario_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.auditoria
    ADD CONSTRAINT auditoria_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES titulacion.usuarios(id);


--
-- Name: cola_correos_notificacion cola_correos_notificacion_notificacion_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.cola_correos_notificacion
    ADD CONSTRAINT cola_correos_notificacion_notificacion_id_fkey FOREIGN KEY (notificacion_id) REFERENCES titulacion.notificaciones(id) ON DELETE CASCADE;


--
-- Name: configuracion_sistema configuracion_sistema_actualizado_por_usuario_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.configuracion_sistema
    ADD CONSTRAINT configuracion_sistema_actualizado_por_usuario_id_fkey FOREIGN KEY (actualizado_por_usuario_id) REFERENCES titulacion.usuarios(id) ON DELETE SET NULL;


--
-- Name: defensas_programadas defensas_programadas_programada_por_usuario_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.defensas_programadas
    ADD CONSTRAINT defensas_programadas_programada_por_usuario_id_fkey FOREIGN KEY (programada_por_usuario_id) REFERENCES titulacion.usuarios(id);


--
-- Name: defensas_programadas defensas_programadas_proyecto_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.defensas_programadas
    ADD CONSTRAINT defensas_programadas_proyecto_id_fkey FOREIGN KEY (proyecto_id) REFERENCES titulacion.proyectos(id) ON DELETE CASCADE;


--
-- Name: docentes docentes_carrera_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.docentes
    ADD CONSTRAINT docentes_carrera_id_fkey FOREIGN KEY (carrera_id) REFERENCES titulacion.carreras(id);


--
-- Name: docentes docentes_usuario_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.docentes
    ADD CONSTRAINT docentes_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES titulacion.usuarios(id);


--
-- Name: documentos documentos_creado_por_usuario_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.documentos
    ADD CONSTRAINT documentos_creado_por_usuario_id_fkey FOREIGN KEY (creado_por_usuario_id) REFERENCES titulacion.usuarios(id);


--
-- Name: documentos documentos_fase_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.documentos
    ADD CONSTRAINT documentos_fase_id_fkey FOREIGN KEY (fase_id) REFERENCES titulacion.fases(id);


--
-- Name: documentos documentos_proyecto_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.documentos
    ADD CONSTRAINT documentos_proyecto_id_fkey FOREIGN KEY (proyecto_id) REFERENCES titulacion.proyectos(id) ON DELETE CASCADE;


--
-- Name: email_confirmation_tokens email_confirmation_tokens_usuario_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.email_confirmation_tokens
    ADD CONSTRAINT email_confirmation_tokens_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES titulacion.usuarios(id) ON DELETE CASCADE;


--
-- Name: entregas_notificaciones_push entregas_notificaciones_push_notificacion_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.entregas_notificaciones_push
    ADD CONSTRAINT entregas_notificaciones_push_notificacion_id_fkey FOREIGN KEY (notificacion_id) REFERENCES titulacion.notificaciones(id) ON DELETE CASCADE;


--
-- Name: entregas_notificaciones_push entregas_notificaciones_push_suscripcion_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.entregas_notificaciones_push
    ADD CONSTRAINT entregas_notificaciones_push_suscripcion_id_fkey FOREIGN KEY (suscripcion_id) REFERENCES titulacion.suscripciones_push(id) ON DELETE CASCADE;


--
-- Name: estudiantes estudiantes_carrera_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.estudiantes
    ADD CONSTRAINT estudiantes_carrera_id_fkey FOREIGN KEY (carrera_id) REFERENCES titulacion.carreras(id);


--
-- Name: estudiantes estudiantes_usuario_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.estudiantes
    ADD CONSTRAINT estudiantes_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES titulacion.usuarios(id);


--
-- Name: formularios_proyecto formularios_proyecto_emitido_por_usuario_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.formularios_proyecto
    ADD CONSTRAINT formularios_proyecto_emitido_por_usuario_id_fkey FOREIGN KEY (emitido_por_usuario_id) REFERENCES titulacion.usuarios(id);


--
-- Name: formularios_proyecto formularios_proyecto_fase_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.formularios_proyecto
    ADD CONSTRAINT formularios_proyecto_fase_id_fkey FOREIGN KEY (fase_id) REFERENCES titulacion.fases(id);


--
-- Name: formularios_proyecto formularios_proyecto_proyecto_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.formularios_proyecto
    ADD CONSTRAINT formularios_proyecto_proyecto_id_fkey FOREIGN KEY (proyecto_id) REFERENCES titulacion.proyectos(id);


--
-- Name: formularios_proyecto formularios_proyecto_tipo_formulario_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.formularios_proyecto
    ADD CONSTRAINT formularios_proyecto_tipo_formulario_id_fkey FOREIGN KEY (tipo_formulario_id) REFERENCES titulacion.tipos_formulario(id);


--
-- Name: gestiones gestiones_carrera_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.gestiones
    ADD CONSTRAINT gestiones_carrera_id_fkey FOREIGN KEY (carrera_id) REFERENCES titulacion.carreras(id);


--
-- Name: historial_estados historial_estados_cambiado_por_usuario_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.historial_estados
    ADD CONSTRAINT historial_estados_cambiado_por_usuario_id_fkey FOREIGN KEY (cambiado_por_usuario_id) REFERENCES titulacion.usuarios(id);


--
-- Name: historial_estados historial_estados_estado_anterior_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.historial_estados
    ADD CONSTRAINT historial_estados_estado_anterior_id_fkey FOREIGN KEY (estado_anterior_id) REFERENCES titulacion.estados_proyecto(id);


--
-- Name: historial_estados historial_estados_estado_nuevo_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.historial_estados
    ADD CONSTRAINT historial_estados_estado_nuevo_id_fkey FOREIGN KEY (estado_nuevo_id) REFERENCES titulacion.estados_proyecto(id);


--
-- Name: historial_estados historial_estados_fase_anterior_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.historial_estados
    ADD CONSTRAINT historial_estados_fase_anterior_id_fkey FOREIGN KEY (fase_anterior_id) REFERENCES titulacion.fases(id);


--
-- Name: historial_estados historial_estados_fase_nueva_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.historial_estados
    ADD CONSTRAINT historial_estados_fase_nueva_id_fkey FOREIGN KEY (fase_nueva_id) REFERENCES titulacion.fases(id);


--
-- Name: historial_estados historial_estados_proyecto_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.historial_estados
    ADD CONSTRAINT historial_estados_proyecto_id_fkey FOREIGN KEY (proyecto_id) REFERENCES titulacion.proyectos(id) ON DELETE CASCADE;


--
-- Name: modalidades_titulacion modalidades_titulacion_carrera_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.modalidades_titulacion
    ADD CONSTRAINT modalidades_titulacion_carrera_id_fkey FOREIGN KEY (carrera_id) REFERENCES titulacion.carreras(id);


--
-- Name: notificaciones notificaciones_proyecto_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.notificaciones
    ADD CONSTRAINT notificaciones_proyecto_id_fkey FOREIGN KEY (proyecto_id) REFERENCES titulacion.proyectos(id) ON DELETE CASCADE;


--
-- Name: notificaciones notificaciones_usuario_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.notificaciones
    ADD CONSTRAINT notificaciones_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES titulacion.usuarios(id) ON DELETE CASCADE;


--
-- Name: objetivos_especificos objetivos_especificos_proyecto_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.objetivos_especificos
    ADD CONSTRAINT objetivos_especificos_proyecto_id_fkey FOREIGN KEY (proyecto_id) REFERENCES titulacion.proyectos(id) ON DELETE CASCADE;


--
-- Name: observaciones observaciones_cerrada_por_usuario_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.observaciones
    ADD CONSTRAINT observaciones_cerrada_por_usuario_id_fkey FOREIGN KEY (cerrada_por_usuario_id) REFERENCES titulacion.usuarios(id);


--
-- Name: observaciones observaciones_respondida_por_usuario_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.observaciones
    ADD CONSTRAINT observaciones_respondida_por_usuario_id_fkey FOREIGN KEY (respondida_por_usuario_id) REFERENCES titulacion.usuarios(id);


--
-- Name: observaciones observaciones_revision_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.observaciones
    ADD CONSTRAINT observaciones_revision_id_fkey FOREIGN KEY (revision_id) REFERENCES titulacion.revisiones(id) ON DELETE CASCADE;


--
-- Name: observaciones observaciones_version_documento_respuesta_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.observaciones
    ADD CONSTRAINT observaciones_version_documento_respuesta_id_fkey FOREIGN KEY (version_documento_respuesta_id) REFERENCES titulacion.versiones_documento(id) ON DELETE SET NULL;


--
-- Name: password_reset_tokens password_reset_tokens_usuario_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.password_reset_tokens
    ADD CONSTRAINT password_reset_tokens_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES titulacion.usuarios(id) ON DELETE CASCADE;


--
-- Name: proyecto_estudiantes proyecto_estudiantes_estudiante_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.proyecto_estudiantes
    ADD CONSTRAINT proyecto_estudiantes_estudiante_id_fkey FOREIGN KEY (estudiante_id) REFERENCES titulacion.estudiantes(id);


--
-- Name: proyecto_estudiantes proyecto_estudiantes_proyecto_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.proyecto_estudiantes
    ADD CONSTRAINT proyecto_estudiantes_proyecto_id_fkey FOREIGN KEY (proyecto_id) REFERENCES titulacion.proyectos(id) ON DELETE CASCADE;


--
-- Name: proyectos proyectos_creado_por_usuario_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.proyectos
    ADD CONSTRAINT proyectos_creado_por_usuario_id_fkey FOREIGN KEY (creado_por_usuario_id) REFERENCES titulacion.usuarios(id);


--
-- Name: proyectos proyectos_estado_actual_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.proyectos
    ADD CONSTRAINT proyectos_estado_actual_id_fkey FOREIGN KEY (estado_actual_id) REFERENCES titulacion.estados_proyecto(id);


--
-- Name: proyectos proyectos_fase_actual_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.proyectos
    ADD CONSTRAINT proyectos_fase_actual_id_fkey FOREIGN KEY (fase_actual_id) REFERENCES titulacion.fases(id);


--
-- Name: proyectos proyectos_gestion_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.proyectos
    ADD CONSTRAINT proyectos_gestion_id_fkey FOREIGN KEY (gestion_id) REFERENCES titulacion.gestiones(id);


--
-- Name: proyectos proyectos_modalidad_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.proyectos
    ADD CONSTRAINT proyectos_modalidad_id_fkey FOREIGN KEY (modalidad_id) REFERENCES titulacion.modalidades_titulacion(id);


--
-- Name: revisiones revisiones_asignacion_proyecto_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.revisiones
    ADD CONSTRAINT revisiones_asignacion_proyecto_id_fkey FOREIGN KEY (asignacion_proyecto_id) REFERENCES titulacion.asignaciones_proyecto(id);


--
-- Name: revisiones revisiones_ronda_revision_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.revisiones
    ADD CONSTRAINT revisiones_ronda_revision_id_fkey FOREIGN KEY (ronda_revision_id) REFERENCES titulacion.rondas_revision(id) ON DELETE CASCADE;


--
-- Name: rol_permisos rol_permisos_permiso_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.rol_permisos
    ADD CONSTRAINT rol_permisos_permiso_id_fkey FOREIGN KEY (permiso_id) REFERENCES titulacion.permisos(id) ON DELETE CASCADE;


--
-- Name: rol_permisos rol_permisos_rol_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.rol_permisos
    ADD CONSTRAINT rol_permisos_rol_id_fkey FOREIGN KEY (rol_id) REFERENCES titulacion.roles(id) ON DELETE CASCADE;


--
-- Name: rondas_revision rondas_revision_fase_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.rondas_revision
    ADD CONSTRAINT rondas_revision_fase_id_fkey FOREIGN KEY (fase_id) REFERENCES titulacion.fases(id);


--
-- Name: rondas_revision rondas_revision_solicitada_por_usuario_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.rondas_revision
    ADD CONSTRAINT rondas_revision_solicitada_por_usuario_id_fkey FOREIGN KEY (solicitada_por_usuario_id) REFERENCES titulacion.usuarios(id);


--
-- Name: rondas_revision rondas_revision_version_documento_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.rondas_revision
    ADD CONSTRAINT rondas_revision_version_documento_id_fkey FOREIGN KEY (version_documento_id) REFERENCES titulacion.versiones_documento(id);


--
-- Name: sesiones_usuario sesiones_usuario_rol_activo_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.sesiones_usuario
    ADD CONSTRAINT sesiones_usuario_rol_activo_id_fkey FOREIGN KEY (rol_activo_id) REFERENCES titulacion.roles(id);


--
-- Name: sesiones_usuario sesiones_usuario_usuario_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.sesiones_usuario
    ADD CONSTRAINT sesiones_usuario_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES titulacion.usuarios(id);


--
-- Name: suscripciones_push suscripciones_push_usuario_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.suscripciones_push
    ADD CONSTRAINT suscripciones_push_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES titulacion.usuarios(id) ON DELETE CASCADE;


--
-- Name: tipos_formulario tipos_formulario_fase_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.tipos_formulario
    ADD CONSTRAINT tipos_formulario_fase_id_fkey FOREIGN KEY (fase_id) REFERENCES titulacion.fases(id);


--
-- Name: usuario_roles usuario_roles_asignado_por_usuario_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.usuario_roles
    ADD CONSTRAINT usuario_roles_asignado_por_usuario_id_fkey FOREIGN KEY (asignado_por_usuario_id) REFERENCES titulacion.usuarios(id);


--
-- Name: usuario_roles usuario_roles_rol_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.usuario_roles
    ADD CONSTRAINT usuario_roles_rol_id_fkey FOREIGN KEY (rol_id) REFERENCES titulacion.roles(id);


--
-- Name: usuario_roles usuario_roles_usuario_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.usuario_roles
    ADD CONSTRAINT usuario_roles_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES titulacion.usuarios(id);


--
-- Name: versiones_documento versiones_documento_documento_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.versiones_documento
    ADD CONSTRAINT versiones_documento_documento_id_fkey FOREIGN KEY (documento_id) REFERENCES titulacion.documentos(id) ON DELETE CASCADE;


--
-- Name: versiones_documento versiones_documento_subido_por_usuario_id_fkey; Type: FK CONSTRAINT; Schema: titulacion; Owner: -
--

ALTER TABLE ONLY titulacion.versiones_documento
    ADD CONSTRAINT versiones_documento_subido_por_usuario_id_fkey FOREIGN KEY (subido_por_usuario_id) REFERENCES titulacion.usuarios(id);


--
-- PostgreSQL database dump complete
--


