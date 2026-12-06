import { App as MCPApp } from "@modelcontextprotocol/ext-apps";
import CloudUploadIcon from "@mui/icons-material/CloudUpload";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import SearchIcon from "@mui/icons-material/Search";
import WineBarIcon from "@mui/icons-material/WineBar";
import {
  Alert,
  Box,
  Button,
  CssBaseline,
  CircularProgress,
  Divider,
  MenuItem,
  Paper,
  Stack,
  TextField,
  ThemeProvider,
  Typography,
} from "@mui/material";
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { ChangeEvent } from "react";
import "./mcp-app.css";
import type { Country } from "@/types/api/country";
import type { Wine } from "@/types/api/wine";
import type { WineType } from "@/types/api/wineType";
import theme from "@/theme";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_IMAGE_DIMENSION = 1600;
const MAX_SOURCE_BYTES = 20 * 1024 * 1024;

type UploadInfo = {
  upload_id: string;
  mime_type: string;
  expires_at: string;
};

type ListToolResult<T> = {
  items: T[];
};

type RegistrationState = {
  name: string;
  producer: string;
  vintage: string;
  country_id: string;
  wine_type_id: string;
  region_id: string;
  appellation_id: string;
  grape_names: string;
  row_number: string;
  column_number: string;
  note: string;
};

type Status = "connecting" | "ready" | "uploading" | "uploaded" | "registering" | "registered";

const initialForm: RegistrationState = {
  name: "",
  producer: "",
  vintage: "",
  country_id: "",
  wine_type_id: "",
  region_id: "",
  appellation_id: "",
  grape_names: "",
  row_number: "",
  column_number: "",
  note: "",
};

const app = new MCPApp({ name: "Cellar App Wine Registration", version: "1.0.0" });

function getStructuredContent<T>(result: { structuredContent?: unknown }): T {
  if (!result.structuredContent || typeof result.structuredContent !== "object") {
    throw new Error("サーバーから有効な応答がありませんでした。");
  }
  return result.structuredContent as T;
}

async function resizeImage(file: File): Promise<Blob> {
  if (file.size === 0 || file.size > MAX_SOURCE_BYTES) {
    throw new Error("画像ファイルは20 MiB以下を選択してください。");
  }
  if (file.type !== "image/jpeg" && file.type !== "image/png") {
    throw new Error("JPEGまたはPNG画像を選択してください。");
  }

  const image = await createImageBitmap(file);
  try {
    const scale = Math.min(1, MAX_IMAGE_DIMENSION / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("画像を処理できませんでした。");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.84),
    );
    if (!blob) throw new Error("画像をJPEGに変換できませんでした。");
    if (blob.size > MAX_UPLOAD_BYTES) {
      throw new Error("圧縮後の画像が5 MiBを超えています。別の写真を選択してください。");
    }
    return blob;
  } finally {
    image.close();
  }
}

async function toBase64(blob: Blob): Promise<string> {
  const dataURL = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("画像を読み込めませんでした。"));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(blob);
  });
  const separator = dataURL.indexOf(",");
  if (separator < 0) throw new Error("画像データを読み込めませんでした。");
  return dataURL.slice(separator + 1);
}

function WineRegistrationApp() {
  const [connected, setConnected] = useState(false);
  const [status, setStatus] = useState<Status>("connecting");
  const [error, setError] = useState("");
  const [upload, setUpload] = useState<UploadInfo | null>(null);
  const [preview, setPreview] = useState("");
  const [form, setForm] = useState<RegistrationState>(initialForm);
  const [matches, setMatches] = useState<Wine[]>([]);
  const [selectedMatch, setSelectedMatch] = useState<Wine | null>(null);
  const [confirmNewWine, setConfirmNewWine] = useState(false);
  const [countries, setCountries] = useState<Country[]>([]);
  const [wineTypes, setWineTypes] = useState<WineType[]>([]);
  const [searchCompleted, setSearchCompleted] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    app.onerror = (event) => {
      if (active) setError(event instanceof Error ? event.message : "MCP Hostとの通信に失敗しました。");
    };
    void app.connect().then(() => {
      if (active) {
        setConnected(true);
        setStatus("ready");
        void Promise.all([
          app.callServerTool({ name: "list_countries", arguments: {} }),
          app.callServerTool({ name: "list_wine_types", arguments: {} }),
        ]).then(([countryResult, wineTypeResult]) => {
          if (!active) return;
          if (countryResult.isError || wineTypeResult.isError) {
            setError("国とワインタイプの一覧を取得できませんでした。");
            return;
          }
          setCountries(getStructuredContent<ListToolResult<Country>>(countryResult).items);
          setWineTypes(getStructuredContent<ListToolResult<WineType>>(wineTypeResult).items);
        }).catch((loadError: unknown) => {
          if (active) setError(loadError instanceof Error ? loadError.message : "マスターデータを取得できませんでした。");
        });
      }
    }).catch((connectError: unknown) => {
      if (active) {
        setError(connectError instanceof Error ? connectError.message : "MCP Hostに接続できません。");
        setStatus("ready");
      }
    });
    return () => {
      active = false;
      void app.close();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const updateForm = (field: keyof RegistrationState, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
    if (field === "name" || field === "producer" || field === "vintage") {
      setSearchCompleted(false);
      setMatches([]);
      setSelectedMatch(null);
      setConfirmNewWine(false);
    }
  };

  const selectImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    try {
      const resized = await resizeImage(file);
      setPreview((current) => {
        if (current) URL.revokeObjectURL(current);
        return URL.createObjectURL(resized);
      });
      setSelectedMatch(null);
      setMatches([]);
      setConfirmNewWine(false);
      setSearchCompleted(false);
      setUpload(null);
      setForm(initialForm);
      setStatus("ready");
    } catch (selectError) {
      setError(selectError instanceof Error ? selectError.message : "画像を選択できませんでした。");
    }
  };

  const uploadImage = async () => {
    if (!preview || !connected) return;
    setBusy(true);
    setStatus("uploading");
    setError("");
    try {
      const response = await fetch(preview);
      const blob = await response.blob();
      const result = await app.callServerTool({
        name: "upload_pending_wine_label_image",
        arguments: { image_base64: await toBase64(blob), mime_type: "image/jpeg" },
      });
      if (result.isError) throw new Error("画像をサーバーへアップロードできませんでした。");
      const uploadInfo = getStructuredContent<UploadInfo>(result);
      setUpload(uploadInfo);
      setStatus("uploaded");
      try {
        const promptResult = await app.sendMessage({
          role: "user",
          content: [{
            type: "text",
            text: `Cellar AppのMCP Appからワインラベル画像を仮登録しました (upload_id: ${uploadInfo.upload_id})。必ず get_pending_wine_label_image を呼び出してImage Contentを取得し、その画像を実際に解析してください。ラベルに見える情報と不確実な情報を区別して提示し、search_winesで重複候補を照合したうえで、確認・修正する項目をユーザーに質問してください。ユーザーの明示承認前に登録Toolを呼び出してはいけません。`,
          }],
        });
        if (promptResult.isError) {
          setError(`画像はアップロード済みです。ClaudeにアップロードID ${uploadInfo.upload_id} の画像取得と解析を依頼してください。`);
        }
      } catch {
        setError(`画像はアップロード済みです。ClaudeにアップロードID ${uploadInfo.upload_id} の画像取得と解析を依頼してください。`);
      }
    } catch (uploadError) {
      setStatus("ready");
      setError(uploadError instanceof Error ? uploadError.message : "画像のアップロードに失敗しました。");
    } finally {
      setBusy(false);
    }
  };

  const checkDuplicates = async () => {
    if (!form.name.trim() || !upload || !connected) return;
    setBusy(true);
    setError("");
    setSearchCompleted(false);
    setMatches([]);
    setSelectedMatch(null);
    setConfirmNewWine(false);
    try {
      const result = await app.callServerTool({
        name: "search_wines",
        arguments: {
          name: form.name.trim(),
          ...(form.producer.trim() ? { producer: form.producer.trim() } : {}),
          ...(form.vintage ? { vintage: Number(form.vintage) } : {}),
          limit: 10,
        },
      });
      if (result.isError) throw new Error("既存ワインを検索できませんでした。");
      setMatches(getStructuredContent<ListToolResult<Wine>>(result).items);
      setSearchCompleted(true);
    } catch (searchError) {
      setError(searchError instanceof Error ? searchError.message : "既存ワインの検索に失敗しました。");
    } finally {
      setBusy(false);
    }
  };

  const register = async () => {
    if (!upload || !connected || !form.name.trim() || !form.row_number || !form.column_number) return;
    if (!searchCompleted) {
      setError("登録前に重複候補を検索してください。");
      return;
    }
    if (!selectedMatch && (!form.country_id || !form.wine_type_id)) {
      setError("新規登録には国とワインタイプを選択してください。");
      return;
    }
    if (matches.length > 0 && !selectedMatch && !confirmNewWine) {
      setError("既存ワインへの追加か、候補とは別のワインとして新規登録するか選択してください。");
      return;
    }
    if (selectedMatch && confirmNewWine) {
      setError("既存ワインへの追加または新規登録のどちらか一方を選択してください。");
      return;
    }
    setBusy(true);
    setStatus("registering");
    setError("");
    try {
      const args = selectedMatch
        ? {
            wine_id: selectedMatch.id,
            row_number: Number(form.row_number),
            column_number: Number(form.column_number),
            note: form.note,
            pending_wine_label_image_id: upload.upload_id,
          }
        : {
            wine: {
              name: form.name.trim(),
              producer: form.producer.trim(),
              ...(form.vintage ? { vintage: Number(form.vintage) } : {}),
              country_id: Number(form.country_id),
              wine_type_id: Number(form.wine_type_id),
              ...(form.region_id ? { region_id: Number(form.region_id) } : {}),
              ...(form.appellation_id ? { appellation_id: Number(form.appellation_id) } : {}),
              ...(form.grape_names.trim()
                ? { grape_names: form.grape_names.split(",").map((name) => name.trim()).filter(Boolean) }
                : {}),
            },
            bottle: {
              row_number: Number(form.row_number),
              column_number: Number(form.column_number),
              note: form.note,
            },
            pending_wine_label_image_id: upload.upload_id,
          };
      const result = await app.callServerTool({
        name: selectedMatch ? "register_bottle" : "register_wine_and_bottle",
        arguments: args,
      });
      if (result.isError) throw new Error("登録に失敗しました。内容と棚位置を確認してください。");
      setStatus("registered");
      setUpload(null);
      setMatches([]);
      setSelectedMatch(null);
      setConfirmNewWine(false);
      setSearchCompleted(false);
    } catch (registerError) {
      setStatus("uploaded");
      setError(registerError instanceof Error ? registerError.message : "登録に失敗しました。");
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    if (!upload || !connected) {
      setUpload(null);
      setPreview("");
      setMatches([]);
      setStatus("ready");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await app.callServerTool({
        name: "cancel_pending_wine_label_image",
        arguments: { upload_id: upload.upload_id },
      });
      if (result.isError) throw new Error("仮登録画像を削除できませんでした。");
      setUpload(null);
      setPreview("");
      setMatches([]);
      setSelectedMatch(null);
      setConfirmNewWine(false);
      setSearchCompleted(false);
      setStatus("ready");
    } catch (cancelError) {
      setError(cancelError instanceof Error ? cancelError.message : "キャンセルに失敗しました。");
    } finally {
      setBusy(false);
    }
  };

  const isPending = !!upload && status !== "registered";

  return (
    <Box sx={{ maxWidth: 720, mx: "auto", p: { xs: 1.5, sm: 3 } }}>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
        <WineBarIcon color="primary" />
        <Typography variant="h5" fontWeight={700}>ワイン登録</Typography>
      </Stack>
      {!connected && (
        <Alert severity={status === "connecting" ? "info" : "warning"} sx={{ mb: 2 }}>
          {status === "connecting" ? "MCP Hostに接続しています..." : "この画面はMCP Apps対応ホストから開いてください。"}
        </Alert>
      )}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
        <Stack spacing={1.5}>
          <Typography variant="h6">1. ラベル画像を選択</Typography>
          <Button component="label" variant="outlined" startIcon={<CloudUploadIcon />} disabled={!connected || busy}>
            写真を選択 / 撮影
            <input hidden type="file" accept="image/jpeg,image/png" onChange={selectImage} />
          </Button>
          {preview && <Box component="img" src={preview} alt="選択したワインラベル" sx={{ maxHeight: 280, maxWidth: "100%", objectFit: "contain", borderRadius: 1 }} />}
          {preview && !upload && (
            <Button variant="contained" onClick={uploadImage} disabled={!connected || busy}>
              {status === "uploading" ? <CircularProgress size={22} color="inherit" /> : "画像を仮登録してClaudeに解析を依頼"}
            </Button>
          )}
          {upload && status !== "registered" && (
            <Alert severity="success">
              画像を仮登録しました。有効期限: {new Date(upload.expires_at).toLocaleString("ja-JP")}。
              Claudeが画像を取得して解析します。
            </Alert>
          )}
          {status === "registered" && <Alert severity="success">ワイン登録と画像の紐付けが完了しました。</Alert>}
        </Stack>
      </Paper>

      {upload && status !== "registered" && (
        <>
          <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
            <Stack spacing={1.5}>
              <Typography variant="h6">2. Claudeの解析結果を確認・修正</Typography>
              <Typography variant="body2" color="text.secondary">
                Claudeがチャットに提示した情報を確認し、必要な項目を修正してください。IDはCellar Appのマスターデータを指定します。
              </Typography>
              <TextField label="ワイン名" value={form.name} onChange={(e) => updateForm("name", e.target.value)} required fullWidth />
              <TextField label="生産者" value={form.producer} onChange={(e) => updateForm("producer", e.target.value)} fullWidth />
              <TextField label="ヴィンテージ" type="number" value={form.vintage} onChange={(e) => updateForm("vintage", e.target.value)} inputProps={{ min: 1800, max: new Date().getFullYear() }} />
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
                <TextField select label="国" value={form.country_id} onChange={(e) => updateForm("country_id", e.target.value)} required fullWidth>
                  {countries.map((country) => <MenuItem key={country.id} value={country.id}>{country.name}</MenuItem>)}
                </TextField>
                <TextField select label="ワインタイプ" value={form.wine_type_id} onChange={(e) => updateForm("wine_type_id", e.target.value)} required fullWidth>
                  {wineTypes.map((wineType) => <MenuItem key={wineType.id} value={wineType.id}>{wineType.name}</MenuItem>)}
                </TextField>
              </Stack>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
                <TextField label="地域ID" type="number" value={form.region_id} onChange={(e) => updateForm("region_id", e.target.value)} fullWidth />
                <TextField label="アペラシオンID" type="number" value={form.appellation_id} onChange={(e) => updateForm("appellation_id", e.target.value)} fullWidth />
              </Stack>
              <TextField label="ブドウ品種 (カンマ区切り)" value={form.grape_names} onChange={(e) => updateForm("grape_names", e.target.value)} fullWidth />
              <Divider />
              <Typography variant="h6">ボトルの登録情報</Typography>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
                <TextField select label="棚 行" value={form.row_number} onChange={(e) => updateForm("row_number", e.target.value)} required fullWidth>
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((row) => <MenuItem key={row} value={row}>{row}</MenuItem>)}
                </TextField>
                <TextField select label="棚 列" value={form.column_number} onChange={(e) => updateForm("column_number", e.target.value)} required fullWidth>
                  {[1, 2, 3, 4, 5, 6, 7].map((column) => <MenuItem key={column} value={column}>{column}</MenuItem>)}
                </TextField>
              </Stack>
              <TextField label="メモ" value={form.note} onChange={(e) => updateForm("note", e.target.value)} fullWidth />
              {matches.length > 0 && (
                <Alert severity="warning">
                  重複候補があります。内容を照合し、既存ワインへ追加する場合は候補を選んでください。
                </Alert>
              )}
              {matches.map((wine) => (
                <Button
                  key={wine.id}
                  variant={selectedMatch?.id === wine.id ? "contained" : "outlined"}
                  onClick={() => {
                    setSelectedMatch(wine);
                    setConfirmNewWine(false);
                  }}
                  sx={{ justifyContent: "flex-start" }}
                >
                  {wine.name} {wine.vintage ? `(${wine.vintage})` : ""} — {wine.producer ?? "生産者不明"}
                </Button>
              ))}
              {matches.length > 0 && (
                <Button
                  variant={confirmNewWine ? "contained" : "outlined"}
                  color={confirmNewWine ? "warning" : "inherit"}
                  onClick={() => {
                    setSelectedMatch(null);
                    setConfirmNewWine(true);
                  }}
                >
                  候補とは別のワインとして新規登録
                </Button>
              )}
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
                <Button variant="outlined" startIcon={<SearchIcon />} onClick={checkDuplicates} disabled={busy || !form.name.trim() || !connected}>
                  重複候補を検索
                </Button>
                <Button variant="contained" onClick={register} disabled={busy || !connected || !searchCompleted || !form.name.trim() || !form.row_number || !form.column_number || (!selectedMatch && (!form.country_id || !form.wine_type_id)) || (matches.length > 0 && !selectedMatch && !confirmNewWine)}>
                  {busy ? <CircularProgress size={22} color="inherit" /> : "内容を確認して登録"}
                </Button>
                <Button color="inherit" startIcon={<DeleteOutlineIcon />} onClick={cancel} disabled={busy}>
                  登録をキャンセル
                </Button>
              </Stack>
              <Typography variant="caption" color="text.secondary">
                「登録」操作はワイン/ボトルの作成と画像の正式紐付けを行います。候補が出た場合は、既存ワインか新規作成かを明示して選択してください。
              </Typography>
            </Stack>
          </Paper>
          {status === "registering" && <CircularProgress size={24} />}
          {isPending && <Typography variant="caption" color="text.secondary">未登録画像は24時間後に自動削除されます。</Typography>}
        </>
      )}
    </Box>
  );
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <WineRegistrationApp />
    </ThemeProvider>
  </React.StrictMode>,
);
