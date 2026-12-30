import { useState, useEffect, useRef } from "react"
import type { ChangeEvent } from "react"
import { Link, Navigate } from "react-router-dom"
import AdminPage from "../components/AdminPage"
import { authFetch, failureMessage, getToken } from "../lib/api"
import { formatPrice } from "../lib/format"
import { sized } from "../lib/images"
import { productForm } from "../lib/resume"
import { uploadPhoto } from "../lib/uploadPhoto"
import { bySize } from "../lib/products"
import type { Variant } from "../lib/products"
import { DetailsTable, SizeChartTable } from "../components/ProductInfo"

const MAX_PHOTOS = 12;
const SIZES = ["S", "M", "L", "XL", "XXL"];

type Category = { id: string; name: string };

type AdminProduct = {
    id: string;
    name: string;
    slug: string;
    description: string;
    details: string;
    sizeChart: string;
    care: string;
    basePrice: number;
    compareAtPrice: number | null;
    weight: number;
    images: string[];
    isActive: boolean;
    category: Category | null;
    variants: Variant[];
};

// What a successful save sends back (an edited or added product, or a new size).
type Saved = { product: AdminProduct; variant: Variant };

// What the form holds: everything as typed, turned into numbers on save.
type Draft = {
    name: string;
    description: string;
    details: string;
    sizeChart: string;
    care: string;
    basePrice: string;
    compareAtPrice: string;
    weight: string;
    color: string;
    images: string;
    isActive: boolean;
    categoryId: string;
    stock: Record<string, string>;
};

function draftOf(product: AdminProduct): Draft {
    return {
        name: product.name,
        description: product.description,
        details: product.details ?? "",
        sizeChart: product.sizeChart ?? "",
        care: product.care ?? "",
        basePrice: String(product.basePrice),
        compareAtPrice: product.compareAtPrice ? String(product.compareAtPrice) : "",
        weight: String(product.weight),
        color: product.variants[0]?.color ?? "",
        images: product.images.join("\n"),
        isActive: product.isActive,
        categoryId: product.category?.id ?? "",
        stock: {},
    };
}

// A new product that's like one already sold: the parts that are usually the
// same are filled in, and what must be its own is left empty.
const copyOf = (product: AdminProduct): Draft =>
    ({ ...draftOf(product), name: "", description: "", color: "", images: "", isActive: false });

const emptyDraft = (categoryId: string): Draft => ({
    name: "", description: "", details: "", sizeChart: "", care: "", basePrice: "", compareAtPrice: "", weight: "", color: "",
    images: "", isActive: false, categoryId, stock: {},
});

// A blank box means "not a number" rather than 0, so the server says what's missing.
const toNumber = (value: string) => (value.trim() === "" ? null : Number(value));

function bodyOf(draft: Draft) {
    return {
        name: draft.name,
        description: draft.description,
        details: draft.details,
        sizeChart: draft.sizeChart,
        care: draft.care,
        basePrice: toNumber(draft.basePrice),
        compareAtPrice: toNumber(draft.compareAtPrice),
        weight: toNumber(draft.weight),
        color: draft.color,
        images: photosIn(draft.images),
        isActive: draft.isActive,
        categoryId: draft.categoryId,
    };
}

const photosIn = (images: string) => images.split("\n").map((line) => line.trim()).filter(Boolean);

function ProductForm({ draft, setDraft, categories, addCategory, isNew, canUpload, uploading, setUploading }: {
    draft: Draft;
    setDraft: (update: (prev: Draft) => Draft) => void;
    categories: Category[];
    // The new category, or the reason it wasn't added.
    addCategory: (name: string) => Promise<Category | string>;
    isNew: boolean;
    canUpload: boolean;
    // Photos on their way ("2 of 5"), or null. Saving waits for them.
    uploading: string | null;
    setUploading: (progress: string | null) => void;
}) {
    const [uploadNote, setUploadNote] = useState("");
    // null while the "Add category" box is closed.
    const [newCategory, setNewCategory] = useState<string | null>(null);
    const [categoryNote, setCategoryNote] = useState("");
    const [addingCategory, setAddingCategory] = useState(false);
    const set = (key: keyof Draft) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
        const value = e.target.value;
        setDraft((prev) => ({ ...prev, [key]: value }));
    };
    const photos = photosIn(draft.images);
    const setPhotos = (urls: string[]) => setDraft((prev) => ({ ...prev, images: urls.join("\n") }));

    // One at a time, so they stay in the order they were picked. Each is added
    // as soon as it's there: if one fails, the others aren't lost.
    async function addPhotos(e: ChangeEvent<HTMLInputElement>) {
        const picked = [...(e.target.files ?? [])];
        // Lets the same photo be picked again after a failure.
        e.target.value = "";
        const files = picked.slice(0, Math.max(0, MAX_PHOTOS - photos.length));
        const problems = files.length < picked.length ? [`A product can have ${MAX_PHOTOS} photos, so ${picked.length - files.length} left out.`] : [];
        setUploadNote("");

        for (const [i, file] of files.entries()) {
            setUploading(`${i + 1} of ${files.length}`);
            try {
                const url = await uploadPhoto(file);
                setDraft((prev) => ({ ...prev, images: [...photosIn(prev.images), url].join("\n") }));
            } catch (err) {
                problems.push(`${file.name}: ${failureMessage(err, err instanceof Error ? err.message : undefined)}`);
            }
        }

        setUploading(null);
        setUploadNote(problems.join(" "));
    }

    async function saveCategory() {
        if (newCategory === null || !newCategory.trim()) return;
        setAddingCategory(true);
        setCategoryNote("");
        const result = await addCategory(newCategory);
        setAddingCategory(false);
        if (typeof result === "string") {
            setCategoryNote(result);
            return;
        }
        setDraft((prev) => ({ ...prev, categoryId: result.id }));
        setNewCategory(null);
        setCategoryNote(`Added "${result.name}" and chose it for this product`);
    }

    return (
        <div>
            <p>
                <label>Name<br /><input value={draft.name} onChange={set("name")} maxLength={100} size={40} /></label>
            </p>
            <p>
                <label>Category (shown above the name on the product page)<br />
                    <select value={draft.categoryId} onChange={set("categoryId")}>
                        {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                </label>
                {newCategory === null ? (
                    <button type="button" onClick={() => { setNewCategory(""); setCategoryNote(""); }}>Add category</button>
                ) : (
                    <>
                        <input value={newCategory} onChange={(e) => setNewCategory(e.target.value)} maxLength={50}
                            placeholder="New category name" aria-label="New category name" autoFocus
                            onKeyDown={(e) => { if (e.key === "Enter") saveCategory(); }} />
                        <button type="button" onClick={saveCategory} disabled={addingCategory || !newCategory.trim()}>Save category</button>
                        <button type="button" onClick={() => { setNewCategory(null); setCategoryNote(""); }} disabled={addingCategory}>Cancel</button>
                    </>
                )}
                {categoryNote && <strong> {categoryNote}</strong>}
            </p>
            <p>
                <label>Description (a blank line starts a new paragraph)<br />
                    <textarea value={draft.description} onChange={set("description")} rows={8} cols={70} maxLength={5000} />
                </label>
            </p>
            <p>
                <label>Product details: one per line, as Label: Value (for example Fabric: Premium Rayon)<br />
                    <textarea value={draft.details} onChange={set("details")} rows={10} cols={70} maxLength={3000} />
                </label>
            </p>
            {draft.details.trim() && (
                <div style={{ maxWidth: 520, marginBottom: 12 }}>
                    How it will look: <DetailsTable text={draft.details} />
                </div>
            )}
            <p>
                <label>
                    Size chart, in inches: the headings on the first line, then one line per size, with commas
                    between (for example Size, Bust, Waist, Hip, Length and then M, 38, 36, 42, 46)<br />
                    <textarea value={draft.sizeChart} onChange={set("sizeChart")} rows={6} cols={70} maxLength={2000} spellCheck={false} />
                </label>
            </p>
            {draft.sizeChart.trim() && (
                <div style={{ maxWidth: 520, marginBottom: 12 }}>
                    How it will look: <SizeChartTable text={draft.sizeChart} />
                </div>
            )}
            <p>
                <label>Wash care: one step per line<br />
                    <textarea value={draft.care} onChange={set("care")} rows={5} cols={70} maxLength={2000} />
                </label>
            </p>
            <p>
                <label className="mb-2 block">Price (₹)<br /><input type="number" inputMode="numeric" min={1} value={draft.basePrice} onChange={set("basePrice")} style={{ width: "7em" }} /></label>
                <label className="mb-2 block">Original price (₹, optional, shown crossed out)<br /><input type="number" inputMode="numeric" min={1} value={draft.compareAtPrice} onChange={set("compareAtPrice")} style={{ width: "7em" }} /></label>
            </p>
            <p>
                <label className="mb-2 block">Packed weight (grams, sent to the courier when booking)<br /><input type="number" inputMode="numeric" min={1} value={draft.weight} onChange={set("weight")} style={{ width: "7em" }} /></label>
                <label className="mb-2 block">Colour<br /><input value={draft.color} onChange={set("color")} maxLength={50} /></label>
            </p>
            {canUpload && (
                <p>
                    <label>Add photos from this device (the first is the main photo)<br />
                        <input type="file" accept="image/*" multiple onChange={addPhotos} disabled={uploading !== null} />
                    </label>
                    {uploading && <span role="status">Uploading {uploading}…</span>}
                    {uploadNote && <strong role="alert"> {uploadNote}</strong>}
                </p>
            )}
            <p>
                <label>{canUpload ? "Or paste links: one Cloudinary image link per line" : "Photos: one Cloudinary image link per line, main photo first"}<br />
                    <textarea value={draft.images} onChange={set("images")} rows={5} cols={90} spellCheck={false} />
                </label>
            </p>
            {photos.length > 0 && (
                <div className="my-3 flex flex-wrap gap-3">
                    {photos.map((url, i) => (
                        <div key={`${i}-${url}`} className="w-24 text-center text-sm">
                            <img src={sized(url, 200)} alt={`Photo ${i + 1} (link not working)`} className="aspect-[2/3] w-full border border-stone bg-sand object-cover" />
                            {i > 1 && (
                                <button type="button" aria-label={`Move photo ${i + 1} earlier`} style={{ margin: "4px 0 0", padding: 0, width: "100%" }}
                                    onClick={() => setPhotos(photos.map((p, j) => (j === i - 1 ? url : j === i ? photos[i - 1]! : p)))}>← Earlier</button>
                            )}
                            {i === 0 ? <span className="block py-1.5 font-medium">Main photo</span> : (
                                <button type="button" style={{ margin: "4px 0 0", padding: 0, width: "100%" }}
                                    onClick={() => setPhotos([url, ...photos.filter((_, j) => j !== i)])}>Make main</button>
                            )}
                            <button type="button" aria-label={`Remove photo ${i + 1}`} style={{ margin: "4px 0 0", padding: 0, width: "100%" }}
                                onClick={() => setPhotos(photos.filter((_, j) => j !== i))}>Remove</button>
                        </div>
                    ))}
                </div>
            )}
            {isNew && (
                <p>
                    Sizes and stock (leave a size blank if you don't sell it):<br />
                    {SIZES.map((size) => (
                        <label key={size}>
                            {size} <input type="number" inputMode="numeric" min={0} value={draft.stock[size] ?? ""} style={{ width: "5em" }}
                                onChange={(e) => {
                                    const value = e.target.value;
                                    setDraft((prev) => ({ ...prev, stock: { ...prev.stock, [size]: value } }));
                                }} />
                        </label>
                    ))}
                </p>
            )}
            <p>
                <label>
                    <input type="checkbox" checked={draft.isActive} onChange={(e) => {
                        const checked = e.target.checked;
                        setDraft((prev) => ({ ...prev, isActive: checked }));
                    }} />
                    On sale (shown in the shop)
                </label>
            </p>
        </div>
    );
}

function AdminProducts() {
    const token = getToken();
    const [products, setProducts] = useState<AdminProduct[] | null>(null);
    const [categories, setCategories] = useState<Category[]>([]);
    const [error, setError] = useState<string | null>(null);
    // The card to bring back into view after its form opens or closes.
    const goTo = useRef<string | null>(null);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [draft, setDraft] = useState<Draft | null>(null);
    // The form as it was opened, to know whether anything would be lost.
    const [opened, setOpened] = useState<Draft | null>(null);
    const unsaved = draft !== null && JSON.stringify(draft) !== JSON.stringify(opened);
    const [message, setMessage] = useState<{ id: string; text: string; atTop?: boolean } | null>(null);
    const [saving, setBusy] = useState(false);
    const [canUpload, setCanUpload] = useState(false);
    const [uploading, setUploading] = useState<string | null>(null);
    const busy = saving || uploading !== null;
    const [newSize, setNewSize] = useState({ size: "", stock: "" });

    useEffect(() => {
        if (!token) return;

        authFetch("/admin/products")
            .then((data) => {
                if (data.products) {
                    setProducts(data.products);
                    setCategories(data.categories ?? []);
                    setCanUpload(data.canUpload === true);
                    // A form left unsaved, by a reload or by going to another page.
                    const left = productForm.read();
                    if (left && (left.id === "new" || data.products.some((p: AdminProduct) => p.id === left.id))) {
                        setEditingId(left.id);
                        setDraft(left.draft as Draft);
                        setOpened(left.opened as Draft);
                        setMessage({ id: left.id, text: "Here's what you hadn't saved yet.", atTop: true });
                        goTo.current = left.id;
                    }
                } else setError(data.error ?? "Could not load products");
            })
            .catch((err) => setError(failureMessage(err)));
    }, [token]);

    useEffect(() => {
        // Not before the list is there: that's when a form left open comes back.
        if (!products) return;
        if (unsaved && editingId) productForm.save({ id: editingId, draft: draft!, opened: opened! });
        else productForm.clear();
    }, [products, unsaved, editingId, draft, opened]);

    useEffect(() => {
        if (!products || goTo.current === null) return;
        document.getElementById(`product-${goTo.current}`)?.scrollIntoView({ block: "start" });
        goTo.current = null;
    }, [products, editingId]);

    // Closing the tab or reloading asks first while the form has changes.
    useEffect(() => {
        if (!unsaved) return;
        const ask = (e: BeforeUnloadEvent) => e.preventDefault();
        window.addEventListener("beforeunload", ask);
        return () => window.removeEventListener("beforeunload", ask);
    }, [unsaved]);

    if (!token) return <Navigate to="/admin/login?from=/admin/products" replace />;
    if (error || !products) return <AdminPage title="Products" error={error} loading />;

    const mayDiscard = () => !unsaved || window.confirm("Leave without saving? What you changed in the open form will be lost.");

    function open(id: string, next: Draft) {
        if (!mayDiscard()) return;
        setEditingId(id);
        setDraft(next);
        setOpened(next);
        goTo.current = id;
        setMessage(null);
        setNewSize({ size: "", stock: "" });
    }

    function close() {
        setEditingId(null);
        setDraft(null);
        setOpened(null);
    }

    function cancel() {
        if (mayDiscard()) close();
    }

    function replace(product: AdminProduct) {
        setProducts((prev) => {
            if (!prev) return prev;
            const rest = prev.filter((p) => p.id !== product.id);
            return [...rest, product].sort((a, b) => a.name.localeCompare(b.name));
        });
    }

    async function send(id: string, path: string, method: string, body: unknown, onDone: (data: Saved) => void) {
        setBusy(true);
        setMessage(null);
        try {
            const data = await authFetch(path, { method, body: JSON.stringify(body) });
            if (data.error) setMessage({ id, text: data.error });
            else onDone(data);
        } catch (err) {
            setMessage({ id, text: failureMessage(err, "Could not reach the server. Nothing was saved.") });
        } finally {
            setBusy(false);
        }
    }

    function saveEdit(product: AdminProduct) {
        if (!draft) return;
        send(product.id, `/admin/products/${product.id}`, "PATCH", bodyOf(draft), (data) => {
            replace(data.product);
            close();
            goTo.current = product.id;
            setMessage({ id: product.id, text: "Saved" });
        });
    }

    function saveNew() {
        if (!draft) return;
        const sizes = SIZES.filter((size) => (draft.stock[size] ?? "").trim() !== "")
            .map((size) => ({ size, stockQuantity: Number(draft.stock[size]) }));
        send("new", "/admin/products", "POST", { ...bodyOf(draft), sizes }, (data) => {
            replace(data.product);
            close();
            goTo.current = data.product.id;
            setMessage({ id: data.product.id, text: data.product.isActive ? "Added, and on sale now" : "Added. Tap \"Put on sale\" when it's ready." });
        });
    }

    // Everything else is sent as it is.
    function setOnSale(product: AdminProduct, isActive: boolean) {
        send(product.id, `/admin/products/${product.id}`, "PATCH", { ...bodyOf(draftOf(product)), isActive }, (data) => {
            replace(data.product);
            setMessage({ id: product.id, text: isActive ? "On sale now" : "Hidden from the shop" });
        });
    }

    function copy(product: AdminProduct) {
        open("new", copyOf(product));
        if (goTo.current === "new") setMessage({ id: "new", text: `Copied from ${product.name}. Check every line, above all the colour in the details.`, atTop: true });
    }

    function addSize(product: AdminProduct) {
        send(product.id, `/admin/products/${product.id}/sizes`, "POST", { size: newSize.size, stockQuantity: toNumber(newSize.stock) }, (data) => {
            const updated = { ...product, variants: [...product.variants, data.variant] };
            replace(updated);
            setNewSize({ size: "", stock: "" });
            setMessage({ id: product.id, text: `Size ${data.variant.size} added` });
        });
    }

    async function addCategory(name: string): Promise<Category | string> {
        try {
            const data = await authFetch("/admin/categories", { method: "POST", body: JSON.stringify({ name }) });
            if (data.error || !data.category) return data.error ?? "Something went wrong";
            setCategories((prev) => [...prev, data.category].sort((a, b) => a.name.localeCompare(b.name)));
            return data.category;
        } catch {
            return "Could not reach the server. Nothing was saved.";
        }
    }

    const note = (id: string) => message?.id === id && !message.atTop && <strong role="status"> {message.text}</strong>;
    const topNote = (id: string) => message?.id === id && message.atTop && <p role="status" className="rounded-box bg-sand px-3 py-2">{message.text}</p>;

    return (
        <AdminPage title="Products">
            <p>Changes show in the shop straight away. Stock is set on the Stock page.</p>

            <section id="product-new" className="scroll-mt-20">
                <h2>Add a product</h2>
                {editingId === "new" && draft ? (
                    <>
                        {topNote("new")}
                        <ProductForm draft={draft} setDraft={(update) => setDraft((prev) => prev && update(prev))} categories={categories} addCategory={addCategory} isNew
                            canUpload={canUpload} uploading={uploading} setUploading={setUploading} />
                        <div className="savebar">
                            <button className="main" onClick={saveNew} disabled={busy}>Add product</button>
                            <button onClick={cancel} disabled={busy}>Cancel</button>
                            {note("new")}
                        </div>
                    </>
                ) : (
                    <p>
                        {!canUpload && "Upload the photos to Cloudinary first, then copy each photo's link. "}
                        <button onClick={() => open("new", emptyDraft(categories[0]?.id ?? ""))} disabled={busy || categories.length === 0}>New product</button>
                    </p>
                )}
            </section>

            {products.map((product) => {
                const missing = SIZES.filter((size) => !product.variants.some((v) => v.size === size));
                return (
                    <section key={product.id} id={`product-${product.id}`} className="scroll-mt-20">
                        <h2>{product.name}</h2>
                        {editingId !== product.id && (product.images[0]
                            ? <img src={sized(product.images[0], 160)} alt="" loading="lazy" className="float-right ml-3 aspect-[2/3] w-16 bg-sand object-cover" />
                            : <strong className="text-rust">No photos yet</strong>)}
                        <p>
                            {product.isActive ? <>On sale · <Link to={`/products/${product.slug}`}>view in shop</Link></> : "Hidden from the shop"}
                            {" · "}{formatPrice(product.basePrice)}
                            {product.compareAtPrice ? ` (was ${formatPrice(product.compareAtPrice)})` : ""}
                            {" · "}sizes {bySize(product.variants).map((v) => v.size).join(", ")}
                            {" · "}{product.weight} g
                        </p>
                        {editingId === product.id && draft ? (
                            <>
                                {topNote(product.id)}
                                <ProductForm draft={draft} setDraft={(update) => setDraft((prev) => prev && update(prev))} categories={categories} addCategory={addCategory} isNew={false}
                                    canUpload={canUpload} uploading={uploading} setUploading={setUploading} />
                                <div className="savebar">
                                    <button className="main" onClick={() => saveEdit(product)} disabled={busy}>Save changes</button>
                                    <button onClick={cancel} disabled={busy}>Cancel</button>
                                    {note(product.id)}
                                </div>
                                {missing.length > 0 && (
                                    <p>
                                        Add a size:{" "}
                                        <select value={newSize.size} onChange={(e) => setNewSize((prev) => ({ ...prev, size: e.target.value }))}>
                                            <option value="">Size</option>
                                            {missing.map((size) => <option key={size} value={size}>{size}</option>)}
                                        </select>
                                        <label>stock <input type="number" inputMode="numeric" min={0} value={newSize.stock} style={{ width: "5em" }}
                                            onChange={(e) => setNewSize((prev) => ({ ...prev, stock: e.target.value }))} /></label>
                                        <button onClick={() => addSize(product)} disabled={busy || !newSize.size}>Add size</button>
                                    </p>
                                )}
                            </>
                        ) : (
                            <p>
                                <button onClick={() => open(product.id, draftOf(product))} disabled={busy}>Edit</button>
                                <button onClick={() => setOnSale(product, !product.isActive)} disabled={busy}>{product.isActive ? "Hide" : "Put on sale"}</button>
                                <button onClick={() => copy(product)} disabled={busy}>Copy to a new product</button>
                                {note(product.id)}
                            </p>
                        )}
                    </section>
                );
            })}
        </AdminPage>
    );
}

export default AdminProducts
