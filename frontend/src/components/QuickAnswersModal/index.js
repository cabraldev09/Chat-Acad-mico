import React, { useState, useEffect, useRef } from "react";

import * as Yup from "yup";
import { Formik, Form, Field } from "formik";
import { toast } from "react-toastify";

import {
  makeStyles,
  Button,
  TextField,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  CircularProgress,
} from "@material-ui/core";
import { green } from "@material-ui/core/colors";
import { QUICK_VARIABLES } from "../../utils/quickVars";
import { Paperclip, X } from "lucide-react";
import { QUICK_MEDIA_ACCEPT, quickAnswerBody, quickMediaProblem } from "../../utils/quickAnswerMedia";
import { i18n } from "../../translate/i18n";

import api from "../../services/api";
import toastError from "../../errors/toastError";

const useStyles = makeStyles((theme) => ({
  root: {
    flexWrap: "wrap",
  },
  textField: {
    marginRight: theme.spacing(1),
    width: "100%",
  },

  btnWrapper: {
    position: "relative",
  },

  buttonProgress: {
    color: "#0693E3",
    position: "absolute",
    top: "50%",
    left: "50%",
    marginTop: -12,
    marginLeft: -12,
  },
  textQuickAnswerContainer: {
    width: "100%",
  },
  // the optional file: the name and its button side by side, same height
  fileRow: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 12 },
  fileName: { flex: "1 1 160px", minWidth: 0, minHeight: 36, display: "flex", alignItems: "center", gap: 6, padding: "0 10px", borderRadius: 8, border: `1px solid ${theme.palette.divider}`, fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  fileBtn: { minHeight: 36, textTransform: "none" },
  fileHint: { width: "100%", fontSize: 12, opacity: 0.7 },
}));

const QuickAnswerSchema = Yup.object().shape({
  shortcut: Yup.string()
    .min(2, "Use pelo menos 2 letras")
    .max(30, "No máximo 30 caracteres")
    .matches(/^[^\s/]+$/, "Sem espaços e sem a barra")
    .required("Escolha um atalho"),
  message: Yup.string()
    .min(2, "Escreva a resposta")
    .max(30000, "Resposta muito longa")
    .required("Escreva a resposta"),
});

const QuickAnswersModal = ({
  open,
  onClose,
  quickAnswerId,
  initialValues,
  onSave,
}) => {
  const classes = useStyles();
  const isMounted = useRef(true);

  const initialState = {
    shortcut: "",
    message: "",
  };

  const [quickAnswer, setQuickAnswer] = useState(initialState);
  // the file chosen now (to send with the form), and whether the one already saved is to be taken out
  const [file, setFile] = useState(null);
  const [removeMedia, setRemoveMedia] = useState(false);
  const fileInput = useRef(null);
  const pickFile = (e) => {
    const chosen = e.target.files && e.target.files[0];
    if (fileInput.current) fileInput.current.value = "";
    if (!chosen) return;
    const problem = quickMediaProblem(chosen);
    if (problem) {
      toast.error(problem);
      return;
    }
    setFile(chosen);
    setRemoveMedia(false);
  };
  const savedMedia = !removeMedia && quickAnswer.mediaName ? quickAnswer.mediaName : null;

  useEffect(() => {
    return () => {
      isMounted.current = false;
    };
  }, []);

  useEffect(() => {
    const fetchQuickAnswer = async () => {
      if (initialValues) {
        setQuickAnswer((prevState) => {
          return { ...prevState, ...initialValues };
        });
      }

      if (!quickAnswerId) return;

      try {
        const { data } = await api.get(`/quickAnswers/${quickAnswerId}`);
        if (isMounted.current) {
          setQuickAnswer(data);
        }
      } catch (err) {
        toastError(err);
      }
    };

    fetchQuickAnswer();
  }, [quickAnswerId, open, initialValues]);

  const handleClose = () => {
    onClose();
    setQuickAnswer(initialState);
    setFile(null);
    setRemoveMedia(false);
  };

  const handleSaveQuickAnswer = async (values) => {
    try {
      if (quickAnswerId) {
        await api.put(`/quickAnswers/${quickAnswerId}`, quickAnswerBody(values, file, removeMedia));
        handleClose();
      } else {
        const { data } = await api.post("/quickAnswers", quickAnswerBody(values, file, false));
        if (onSave) {
          onSave(data);
        }
        handleClose();
      }
      toast.success(i18n.t("quickAnswersModal.success"));
    } catch (err) {
      toastError(err);
    }
  };

  return (
    <div className={classes.root}>
      <Dialog
        open={open}
        onClose={handleClose}
        maxWidth="sm"
        fullWidth
        scroll="paper"
      >
        <DialogTitle id="form-dialog-title">
          {quickAnswerId
            ? `${i18n.t("quickAnswersModal.title.edit")}`
            : `${i18n.t("quickAnswersModal.title.add")}`}
        </DialogTitle>
        <Formik
          initialValues={quickAnswer}
          enableReinitialize={true}
          validationSchema={QuickAnswerSchema}
          onSubmit={(values, actions) => {
            setTimeout(() => {
              handleSaveQuickAnswer(values);
              actions.setSubmitting(false);
            }, 400);
          }}
        >
          {({ values, errors, touched, isSubmitting, setFieldValue }) => (
            <Form>
              <DialogContent dividers>
                <div className={classes.textQuickAnswerContainer}>
                  <Field
                    as={TextField}
                    label={i18n.t("quickAnswersModal.form.shortcut")}
                    name="shortcut"
                    autoFocus
                    error={touched.shortcut && Boolean(errors.shortcut)}
                    helperText={(touched.shortcut && errors.shortcut) || "Na conversa, digite / e o atalho para usar esta resposta"}
                    variant="outlined"
                    margin="dense"
                    className={classes.textField}
                    fullWidth
                  />
                </div>
                <div className={classes.textQuickAnswerContainer}>
                  <Field
                    as={TextField}
                    label={i18n.t("quickAnswersModal.form.message")}
                    name="message"
                    error={touched.message && Boolean(errors.message)}
                    helperText={touched.message && errors.message}
                    variant="outlined"
                    margin="dense"
                    className={classes.textField}
                    multiline
                    rows={9}
                    fullWidth
                  />
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8, alignItems: "center" }}>
                    <span style={{ fontSize: 12, opacity: 0.7 }}>Inserir:</span>
                    {QUICK_VARIABLES.map((v) => (
                      <button
                        key={v.token}
                        type="button"
                        title={v.help}
                        onClick={() => setFieldValue("message", `${values.message || ""}${v.token}`)}
                        style={{ border: "1px solid rgba(127,127,127,.35)", background: "transparent", color: "inherit", borderRadius: 999, padding: "2px 10px", fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}
                      >
                        {v.token}
                      </button>
                    ))}
                  </div>
                  <div className={classes.fileRow}>
                    <input ref={fileInput} type="file" accept={QUICK_MEDIA_ACCEPT} onChange={pickFile} style={{ display: "none" }} aria-label="Arquivo da resposta rápida" />
                    {(file || savedMedia) && (
                      <span className={classes.fileName} title={file ? file.name : savedMedia}>
                        <Paperclip size={15} aria-hidden="true" />
                        {file ? file.name : savedMedia}
                      </span>
                    )}
                    <Button variant="outlined" size="small" className={classes.fileBtn} startIcon={<Paperclip size={16} />} onClick={() => fileInput.current && fileInput.current.click()}>
                      {file || savedMedia ? "Trocar arquivo" : "Anexar arquivo"}
                    </Button>
                    {(file || savedMedia) && (
                      <Button variant="outlined" size="small" className={classes.fileBtn} startIcon={<X size={16} />} onClick={() => { setFile(null); if (quickAnswer.mediaName) setRemoveMedia(true); }}>
                        Remover
                      </Button>
                    )}
                    <span className={classes.fileHint}>Opcional: imagem, áudio, vídeo ou PDF de até 16 MB. O texto vai como legenda.</span>
                  </div>
                </div>
              </DialogContent>
              <DialogActions>
                <Button
                  onClick={handleClose}
                  color="secondary"
                  disabled={isSubmitting}
                  variant="outlined"
                >
                  {i18n.t("quickAnswersModal.buttons.cancel")}
                </Button>
                <Button
                  type="submit"
                  color="primary"
                  disabled={isSubmitting}
                  variant="contained"
                  className={classes.btnWrapper}
                >
                  {quickAnswerId
                    ? `${i18n.t("quickAnswersModal.buttons.okEdit")}`
                    : `${i18n.t("quickAnswersModal.buttons.okAdd")}`}
                  {isSubmitting && (
                    <CircularProgress
                      size={24}
                      className={classes.buttonProgress}
                    />
                  )}
                </Button>
              </DialogActions>
            </Form>
          )}
        </Formik>
      </Dialog>
    </div>
  );
};

export default QuickAnswersModal;
