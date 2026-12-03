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
-- Data for Name: carreras; Type: TABLE DATA; Schema: titulacion; Owner: -
--

INSERT INTO titulacion.carreras (id, codigo, nombre, activa, creado_en) VALUES ('567e5529-541d-44cc-acea-7190194ab17f', 'SIS', 'Ingeniería en Sistemas Informáticos', true, '2026-09-05 20:51:42.632894+00');
INSERT INTO titulacion.carreras (id, codigo, nombre, activa, creado_en) VALUES ('e2f8ca0f-e978-4fc9-b4be-589501190098', 'INF', 'Técnico Superior en Videojuegos', true, '2026-09-05 20:51:42.632894+00');


--
-- Data for Name: estados_proyecto; Type: TABLE DATA; Schema: titulacion; Owner: -
--

INSERT INTO titulacion.estados_proyecto (id, codigo, nombre, descripcion, es_final, permite_edicion_estudiante, color_referencial) VALUES ('55ab5440-ef4e-4109-b2e6-a8b3b13144d3', 'REGISTRADO', 'Registrado', 'Propuesta formal registrada.', false, false, 'azul');
INSERT INTO titulacion.estados_proyecto (id, codigo, nombre, descripcion, es_final, permite_edicion_estudiante, color_referencial) VALUES ('37039ebd-a0f9-49ef-a299-fcd4ab43b011', 'ASIGNADO', 'Responsables asignados', 'Tutor y/o revisores designados.', false, false, 'azul');
INSERT INTO titulacion.estados_proyecto (id, codigo, nombre, descripcion, es_final, permite_edicion_estudiante, color_referencial) VALUES ('20dc5ced-c626-4b13-a739-838c3a3c1c21', 'EN_REVISION', 'En revisión', 'Existe una ronda técnica pendiente.', false, false, 'azul');
INSERT INTO titulacion.estados_proyecto (id, codigo, nombre, descripcion, es_final, permite_edicion_estudiante, color_referencial) VALUES ('f50efc81-bfa2-40a6-8d87-7def27087bb3', 'OBSERVADO', 'Observado', 'El estudiante debe atender observaciones.', false, true, 'naranja');
INSERT INTO titulacion.estados_proyecto (id, codigo, nombre, descripcion, es_final, permite_edicion_estudiante, color_referencial) VALUES ('f21646c1-4f7a-4fa1-bca9-3b1d4a6de1e5', 'APROBADO_TECNICO', 'Aprobado técnicamente', 'Revisión técnica completada.', false, false, 'verde');
INSERT INTO titulacion.estados_proyecto (id, codigo, nombre, descripcion, es_final, permite_edicion_estudiante, color_referencial) VALUES ('ed1e6a6a-1ca5-42bf-9441-d927c0c70776', 'PENDIENTE_APROBACION', 'Pendiente de aprobación institucional', 'Esperando decisión del PAA o Director autorizado.', false, false, 'azul');
INSERT INTO titulacion.estados_proyecto (id, codigo, nombre, descripcion, es_final, permite_edicion_estudiante, color_referencial) VALUES ('d4653117-834c-4353-9810-367d4a1de2e6', 'APROBADO_INSTITUCIONAL', 'Aprobado institucionalmente', 'La fase cuenta con decisión institucional.', false, false, 'verde');
INSERT INTO titulacion.estados_proyecto (id, codigo, nombre, descripcion, es_final, permite_edicion_estudiante, color_referencial) VALUES ('dd9acf40-9c49-4f4d-a46b-41afa60f8eae', 'EN_DOCUMENTO_PRIVADO', 'Documento privado', 'Fase de documento privado.', false, true, 'azul');
INSERT INTO titulacion.estados_proyecto (id, codigo, nombre, descripcion, es_final, permite_edicion_estudiante, color_referencial) VALUES ('297ef83e-73cc-4726-975b-20dd0dc85941', 'EN_DOCUMENTO_PUBLICO', 'Documento público', 'Fase de documento público.', false, true, 'azul');
INSERT INTO titulacion.estados_proyecto (id, codigo, nombre, descripcion, es_final, permite_edicion_estudiante, color_referencial) VALUES ('25f0f09b-473c-4898-99a9-251772b6270e', 'FINALIZADO', 'Finalizado', 'Proceso de titulación concluido.', true, false, 'verde');
INSERT INTO titulacion.estados_proyecto (id, codigo, nombre, descripcion, es_final, permite_edicion_estudiante, color_referencial) VALUES ('1c316840-687b-4ca9-a00b-e49654d683a6', 'ANULADO', 'Anulado', 'Proceso cerrado administrativamente sin eliminar la trazabilidad.', true, false, 'rojo');
INSERT INTO titulacion.estados_proyecto (id, codigo, nombre, descripcion, es_final, permite_edicion_estudiante, color_referencial) VALUES ('bc265f0f-103c-44f7-94eb-7a36939094e6', 'PENDIENTE_APROBACION_DAAP', 'Pendiente de aprobación DAAP', 'El documento privado espera la decisión del DAAP.', false, false, 'amarillo');


--
-- Data for Name: fases; Type: TABLE DATA; Schema: titulacion; Owner: -
--

INSERT INTO titulacion.fases (id, codigo, nombre, orden, descripcion, activa) VALUES ('18483887-59f6-4014-81ed-1735abf5f5cd', 'REGISTRO', 'Registro de propuesta', 1, 'Presentación formal del perfil y emisión de F1.', true);
INSERT INTO titulacion.fases (id, codigo, nombre, orden, descripcion, activa) VALUES ('d4fb6e45-fbc6-4944-a53b-8b9d2a7c8948', 'REVISION_PERFIL', 'Revisión del perfil', 2, 'Revisión técnica del perfil presentado.', true);
INSERT INTO titulacion.fases (id, codigo, nombre, orden, descripcion, activa) VALUES ('ce407eeb-abd7-40cd-aec8-23cb10763c52', 'APROBACION_PERFIL', 'Aprobación institucional', 3, 'Decisión institucional posterior a la revisión técnica.', true);
INSERT INTO titulacion.fases (id, codigo, nombre, orden, descripcion, activa) VALUES ('c31cca4f-c701-4861-bace-fcc090563145', 'DOCUMENTO_PRIVADO', 'Documento privado', 4, 'Entrega y evaluación del documento privado.', true);
INSERT INTO titulacion.fases (id, codigo, nombre, orden, descripcion, activa) VALUES ('e8472b31-4b85-4c9f-b6fb-cc980d3bbbbb', 'DOCUMENTO_PUBLICO', 'Documento público', 5, 'Entrega y evaluación del documento público.', true);
INSERT INTO titulacion.fases (id, codigo, nombre, orden, descripcion, activa) VALUES ('e2460321-f1d2-4237-99a5-8b5ae4981aaa', 'CIERRE', 'Cierre', 6, 'Emisión del formulario final y cierre del proceso.', true);


--
-- Data for Name: gestiones; Type: TABLE DATA; Schema: titulacion; Owner: -
--

INSERT INTO titulacion.gestiones (id, carrera_id, codigo, nombre, fecha_inicio, fecha_fin, activa) VALUES ('8e200463-06fb-43ac-ac2b-59638fcbae11', '567e5529-541d-44cc-acea-7190194ab17f', 'SIS-2026', 'Gestion de Titulacion SIS 2026', '2026-01-15', '2026-12-15', true);


--
-- Data for Name: modalidades_titulacion; Type: TABLE DATA; Schema: titulacion; Owner: -
--

INSERT INTO titulacion.modalidades_titulacion (id, carrera_id, codigo, nombre, descripcion, activa) VALUES ('f1d3e4b1-d169-4548-91d3-6d540cb49673', '567e5529-541d-44cc-acea-7190194ab17f', 'TESIS', 'Tesis de grado', 'Modalidad de investigacion aplicada.', true);
INSERT INTO titulacion.modalidades_titulacion (id, carrera_id, codigo, nombre, descripcion, activa) VALUES ('11c96b32-d3cf-4745-8450-f38361be9ed0', '567e5529-541d-44cc-acea-7190194ab17f', 'PROYECTO_GRADO', 'Proyecto de grado', 'Modalidad aplicada para resolver una necesidad institucional.', true);
INSERT INTO titulacion.modalidades_titulacion (id, carrera_id, codigo, nombre, descripcion, activa) VALUES ('e4e3de8b-b6fd-4097-baea-fd9b15831bfa', 'e2f8ca0f-e978-4fc9-b4be-589501190098', 'PROYECTO_GRADO', 'Proyecto de grado', 'Modalidad aplicada para Ingenieria Informatica.', true);
INSERT INTO titulacion.modalidades_titulacion (id, carrera_id, codigo, nombre, descripcion, activa) VALUES ('e4a02536-8795-4f94-95bb-38073ac141f5', '567e5529-541d-44cc-acea-7190194ab17f', 'TRABAJO_DIRIGIDO', 'Trabajo dirigido', NULL, true);
INSERT INTO titulacion.modalidades_titulacion (id, carrera_id, codigo, nombre, descripcion, activa) VALUES ('5bdf3d2c-880f-4908-9d1d-d3adff78c4e6', 'e2f8ca0f-e978-4fc9-b4be-589501190098', 'TESIS', 'Tesis de grado', NULL, true);
INSERT INTO titulacion.modalidades_titulacion (id, carrera_id, codigo, nombre, descripcion, activa) VALUES ('d4307554-3428-4dde-924a-e626a7bb3a28', 'e2f8ca0f-e978-4fc9-b4be-589501190098', 'TRABAJO_DIRIGIDO', 'Trabajo dirigido', NULL, true);


--
-- Data for Name: permisos; Type: TABLE DATA; Schema: titulacion; Owner: -
--

INSERT INTO titulacion.permisos (id, codigo, nombre, descripcion, creado_en) VALUES ('90d34df2-bbc2-409a-a705-e575760f83a1', 'PROYECTO_REGISTRAR', 'Registrar proyecto', 'Formalizar una propuesta de titulación.', '2026-09-05 20:34:57.577821+00');
INSERT INTO titulacion.permisos (id, codigo, nombre, descripcion, creado_en) VALUES ('d0c78618-957c-4bcd-820c-a7baeb94ba1a', 'PROYECTO_ASIGNAR', 'Asignar responsables', 'Designar tutor y revisores, o reemplazarlos.', '2026-09-05 20:34:57.577821+00');
INSERT INTO titulacion.permisos (id, codigo, nombre, descripcion, creado_en) VALUES ('df724d81-646a-493d-8296-f7aa2f979df0', 'REVISION_EMITIR', 'Emitir revisión', 'Registrar una decisión técnica y observaciones.', '2026-09-05 20:34:57.577821+00');
INSERT INTO titulacion.permisos (id, codigo, nombre, descripcion, creado_en) VALUES ('61d0568d-a454-45f4-9620-af251a1af7be', 'FORMULARIO_EMITIR', 'Emitir formulario', 'Emitir un formulario institucional oficial.', '2026-09-05 20:34:57.577821+00');
INSERT INTO titulacion.permisos (id, codigo, nombre, descripcion, creado_en) VALUES ('ab71eab3-50ad-42ae-b733-4ed53ef05291', 'APROBACION_EMITIR', 'Emitir aprobación', 'Registrar una decisión institucional.', '2026-09-05 20:34:57.577821+00');
INSERT INTO titulacion.permisos (id, codigo, nombre, descripcion, creado_en) VALUES ('36069505-bc1f-424a-a344-d136141c8e45', 'PROYECTO_ANULAR', 'Anular proyecto', 'Cerrar administrativamente un proyecto conservando el historial.', '2026-09-05 20:34:57.577821+00');
INSERT INTO titulacion.permisos (id, codigo, nombre, descripcion, creado_en) VALUES ('858a591f-f63a-4f53-919d-c834f87493f3', 'AUDITORIA_VER', 'Consultar auditoría', 'Ver el registro de acciones relevantes.', '2026-09-05 20:34:57.577821+00');
INSERT INTO titulacion.permisos (id, codigo, nombre, descripcion, creado_en) VALUES ('a9619ddb-c41e-4062-9b8a-06323de3a0fc', 'USUARIOS_GESTIONAR', 'Gestionar usuarios', 'Administrar usuarios y roles.', '2026-09-05 20:34:57.577821+00');


--
-- Data for Name: roles; Type: TABLE DATA; Schema: titulacion; Owner: -
--

INSERT INTO titulacion.roles (id, codigo, nombre, descripcion, activo, creado_en) VALUES ('381fef4f-1bee-4312-bb93-d67298835ff9', 'ESTUDIANTE', 'Estudiante', 'Registra y da seguimiento a su propio proyecto.', true, '2026-09-05 20:34:57.577821+00');
INSERT INTO titulacion.roles (id, codigo, nombre, descripcion, activo, creado_en) VALUES ('04979f09-ce4a-4ba1-a14a-b7649cc28540', 'DOCENTE', 'Docente', 'Perfil académico base; puede recibir roles operativos adicionales.', true, '2026-09-05 20:34:57.577821+00');
INSERT INTO titulacion.roles (id, codigo, nombre, descripcion, activo, creado_en) VALUES ('a2e2ec76-ea69-4d83-842b-694ea047ab67', 'TUTOR', 'Tutor', 'Guía y evalúa técnicamente versiones asignadas.', true, '2026-09-05 20:34:57.577821+00');
INSERT INTO titulacion.roles (id, codigo, nombre, descripcion, activo, creado_en) VALUES ('db9214a5-1786-476f-a942-2c4c0f4a9f1d', 'REVISOR', 'Revisor', 'Evalúa técnicamente documentos asignados.', true, '2026-09-05 20:34:57.577821+00');
INSERT INTO titulacion.roles (id, codigo, nombre, descripcion, activo, creado_en) VALUES ('074afe67-d1c4-4a1d-9fcb-23d829b5976f', 'PAA', 'PAA', 'Emite o valida decisiones institucionales de la unidad académica.', true, '2026-09-05 20:34:57.577821+00');
INSERT INTO titulacion.roles (id, codigo, nombre, descripcion, activo, creado_en) VALUES ('96d97485-f205-48a9-886b-ec2c58fd7048', 'ADMINISTRADOR', 'Administrador', 'Opera la gestión diaria del sistema.', true, '2026-09-05 20:34:57.577821+00');
INSERT INTO titulacion.roles (id, codigo, nombre, descripcion, activo, creado_en) VALUES ('80e15bd3-49ef-4367-8af9-b8da65992196', 'DIRECTOR_CARRERA', 'Director de Carrera', 'Supervisa y controla el proceso integral de la carrera.', false, '2026-09-05 20:34:57.577821+00');
INSERT INTO titulacion.roles (id, codigo, nombre, descripcion, activo, creado_en) VALUES ('46e11fab-0e60-4b54-897b-8c8adb7e47ca', 'DAAP', 'DAAP', 'Aprueba el documento privado antes de la defensa.', true, '2026-11-28 15:58:08.577256+00');
INSERT INTO titulacion.roles (id, codigo, nombre, descripcion, activo, creado_en) VALUES ('d0477ab7-28fe-47a6-a7d2-ad4d070f0461', 'SECRETARIA', 'Secretaría', 'Consulta proyectos, estudiantes, docentes y defensas en solo lectura.', true, '2026-11-29 06:34:49.233327+00');


--
-- Data for Name: rol_permisos; Type: TABLE DATA; Schema: titulacion; Owner: -
--

INSERT INTO titulacion.rol_permisos (rol_id, permiso_id, otorgado_en) VALUES ('381fef4f-1bee-4312-bb93-d67298835ff9', '90d34df2-bbc2-409a-a705-e575760f83a1', '2026-09-05 20:34:57.577821+00');
INSERT INTO titulacion.rol_permisos (rol_id, permiso_id, otorgado_en) VALUES ('a2e2ec76-ea69-4d83-842b-694ea047ab67', 'df724d81-646a-493d-8296-f7aa2f979df0', '2026-09-05 20:34:57.577821+00');
INSERT INTO titulacion.rol_permisos (rol_id, permiso_id, otorgado_en) VALUES ('db9214a5-1786-476f-a942-2c4c0f4a9f1d', 'df724d81-646a-493d-8296-f7aa2f979df0', '2026-09-05 20:34:57.577821+00');
INSERT INTO titulacion.rol_permisos (rol_id, permiso_id, otorgado_en) VALUES ('074afe67-d1c4-4a1d-9fcb-23d829b5976f', 'ab71eab3-50ad-42ae-b733-4ed53ef05291', '2026-09-05 20:34:57.577821+00');
INSERT INTO titulacion.rol_permisos (rol_id, permiso_id, otorgado_en) VALUES ('96d97485-f205-48a9-886b-ec2c58fd7048', 'd0c78618-957c-4bcd-820c-a7baeb94ba1a', '2026-09-05 20:34:57.577821+00');
INSERT INTO titulacion.rol_permisos (rol_id, permiso_id, otorgado_en) VALUES ('96d97485-f205-48a9-886b-ec2c58fd7048', '61d0568d-a454-45f4-9620-af251a1af7be', '2026-09-05 20:34:57.577821+00');
INSERT INTO titulacion.rol_permisos (rol_id, permiso_id, otorgado_en) VALUES ('96d97485-f205-48a9-886b-ec2c58fd7048', '36069505-bc1f-424a-a344-d136141c8e45', '2026-09-05 20:34:57.577821+00');
INSERT INTO titulacion.rol_permisos (rol_id, permiso_id, otorgado_en) VALUES ('96d97485-f205-48a9-886b-ec2c58fd7048', 'a9619ddb-c41e-4062-9b8a-06323de3a0fc', '2026-09-05 20:34:57.577821+00');
INSERT INTO titulacion.rol_permisos (rol_id, permiso_id, otorgado_en) VALUES ('80e15bd3-49ef-4367-8af9-b8da65992196', 'd0c78618-957c-4bcd-820c-a7baeb94ba1a', '2026-09-05 20:34:57.577821+00');
INSERT INTO titulacion.rol_permisos (rol_id, permiso_id, otorgado_en) VALUES ('80e15bd3-49ef-4367-8af9-b8da65992196', '61d0568d-a454-45f4-9620-af251a1af7be', '2026-09-05 20:34:57.577821+00');
INSERT INTO titulacion.rol_permisos (rol_id, permiso_id, otorgado_en) VALUES ('80e15bd3-49ef-4367-8af9-b8da65992196', 'ab71eab3-50ad-42ae-b733-4ed53ef05291', '2026-09-05 20:34:57.577821+00');
INSERT INTO titulacion.rol_permisos (rol_id, permiso_id, otorgado_en) VALUES ('80e15bd3-49ef-4367-8af9-b8da65992196', '36069505-bc1f-424a-a344-d136141c8e45', '2026-09-05 20:34:57.577821+00');
INSERT INTO titulacion.rol_permisos (rol_id, permiso_id, otorgado_en) VALUES ('80e15bd3-49ef-4367-8af9-b8da65992196', '858a591f-f63a-4f53-919d-c834f87493f3', '2026-09-05 20:34:57.577821+00');
INSERT INTO titulacion.rol_permisos (rol_id, permiso_id, otorgado_en) VALUES ('80e15bd3-49ef-4367-8af9-b8da65992196', 'a9619ddb-c41e-4062-9b8a-06323de3a0fc', '2026-09-05 20:34:57.577821+00');


--
-- Data for Name: tipos_formulario; Type: TABLE DATA; Schema: titulacion; Owner: -
--

INSERT INTO titulacion.tipos_formulario (id, codigo, nombre, descripcion, fase_id, activo) VALUES ('53053e38-a6a9-4e52-a25c-11ce4572b08c', 'F1', 'Formulario 1 - Registro de propuesta', 'Documento oficial que formaliza la propuesta.', '18483887-59f6-4014-81ed-1735abf5f5cd', true);
INSERT INTO titulacion.tipos_formulario (id, codigo, nombre, descripcion, fase_id, activo) VALUES ('2bd75c24-9689-45b7-a250-260021165d81', 'F2', 'Formulario 2 - Aprobación de perfil', 'Documento oficial asociado a la decisión institucional del perfil.', 'ce407eeb-abd7-40cd-aec8-23cb10763c52', true);
INSERT INTO titulacion.tipos_formulario (id, codigo, nombre, descripcion, fase_id, activo) VALUES ('e3d8c356-84c6-4952-8055-d4e5f04aecf4', 'F3', 'Formulario 3 - Documento privado', 'Documento oficial emitido al cumplir la fase privada.', 'c31cca4f-c701-4861-bace-fcc090563145', true);
INSERT INTO titulacion.tipos_formulario (id, codigo, nombre, descripcion, fase_id, activo) VALUES ('f1b9f23b-5fc7-411d-847d-b39716b02a64', 'F4', 'Formulario 4 - Cierre', 'Documento oficial de cierre del proceso.', 'e2460321-f1d2-4237-99a5-8b5ae4981aaa', true);


--
-- PostgreSQL database dump complete
--


