import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { AlertTriangle, History, Trash2 } from 'lucide-react';
import { API } from '@/App';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
const accountSummary = (u) =>
  [plural(u.students, 'student'), plural(u.parents, 'parent'), plural(u.teachers, 'teacher')].join(', ');
const errorText = (error, fallback) => error.response?.data?.detail || fallback;

const UploadRow = ({ upload, onDelete }) => (
  <div className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg" data-testid={`upload-row-${upload.batch_id}`}>
    <div className="flex-1 min-w-0">
      <p className="font-medium text-gray-800 truncate">{upload.file_name || 'Bulk upload'}</p>
      <p className="text-xs text-gray-500">
        {new Date(upload.created_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
      </p>
      <p className="text-sm text-gray-600">{accountSummary(upload)}</p>
    </div>
    <Button
      variant="outline"
      onClick={() => onDelete(upload)}
      className="text-red-600 border-red-200 hover:bg-red-50"
      data-testid={`delete-upload-${upload.batch_id}`}
    >
      <Trash2 className="w-4 h-4 mr-2" /> Delete
    </Button>
  </div>
);

const ConfirmDelete = ({ upload, onCancel, onDone }) => {
  const [preview, setPreview] = useState(null);
  const [typed, setTyped] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    axios.get(`${API}/school/uploads/${upload.batch_id}/deletion-preview`, { withCredentials: true })
      .then((res) => setPreview(res.data))
      .catch((error) => {
        toast.error(errorText(error, 'Failed to check this upload'));
        onCancel();
      });
  }, [upload.batch_id, onCancel]);

  const handleDelete = async () => {
    setDeleting(true);
    try {
      const { data } = await axios.delete(`${API}/school/uploads/${upload.batch_id}`, { withCredentials: true });
      toast.success(`Deleted ${accountSummary(data)}`);
      onDone();
    } catch (error) {
      toast.error(errorText(error, 'Failed to delete upload'));
      setDeleting(false);
    }
  };

  if (!preview) return <p className="text-sm text-gray-500 py-6 text-center">Checking accounts...</p>;

  return (
    <div className="space-y-4" data-testid="confirm-delete-upload">
      <p className="text-sm text-gray-700" data-testid="delete-upload-summary">
        This permanently deletes <strong>{accountSummary(preview)}</strong> and{' '}
        <strong>{preview.classrooms} {preview.classrooms === 1 ? 'class' : 'classes'}</strong> created by{' '}
        <strong>{upload.file_name || 'this upload'}</strong>. It cannot be undone. Accounts that existed before the upload are not deleted.
      </p>
      {preview.logged_in > 0 && (
        <p className="flex gap-2 text-sm bg-red-50 border border-red-200 rounded-lg p-3 text-red-700" data-testid="delete-upload-logged-in">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          {preview.logged_in} of these accounts {preview.logged_in === 1 ? 'has' : 'have'} already signed in and will lose access.
        </p>
      )}
      {preview.kept.length > 0 && (
        <p className="text-sm bg-amber-50 border border-amber-200 rounded-lg p-3 text-amber-700" data-testid="delete-upload-kept">
          Kept because students outside this upload still use them:{' '}
          {preview.kept.map((u) => `${u.name} (${u.role})`).join(', ')}
        </p>
      )}
      <Input
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        placeholder="Type DELETE to confirm"
        aria-label="Type DELETE to confirm"
        data-testid="delete-upload-confirm-input"
      />
      <div className="flex justify-end gap-3">
        <Button variant="outline" onClick={onCancel} disabled={deleting} data-testid="cancel-delete-upload-btn">Cancel</Button>
        <Button
          onClick={handleDelete}
          disabled={typed.trim().toUpperCase() !== 'DELETE' || deleting}
          className="bg-red-600 hover:bg-red-700 text-white"
          data-testid="confirm-delete-upload-btn"
        >
          {deleting ? 'Deleting...' : 'Delete upload'}
        </Button>
      </div>
    </div>
  );
};

export const SchoolUploadHistory = ({ open, onOpenChange, onDeleted }) => {
  const [uploads, setUploads] = useState(null);
  const [target, setTarget] = useState(null);
  const clearTarget = useCallback(() => setTarget(null), []);

  useEffect(() => {
    if (!open) return;
    setTarget(null);
    setUploads(null);
    axios.get(`${API}/school/uploads`, { withCredentials: true })
      .then((res) => setUploads(res.data.uploads))
      .catch((error) => {
        toast.error(errorText(error, 'Failed to load past uploads'));
        onOpenChange(false);
      });
  }, [open, onOpenChange]);

  const handleDone = () => {
    onOpenChange(false);
    onDeleted();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-white max-w-xl max-h-[90vh] overflow-y-auto" data-testid="upload-history-dialog">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <History className="w-5 h-5 text-[#3D5A80]" />
            {target ? 'Delete this upload?' : 'Past Uploads'}
          </DialogTitle>
        </DialogHeader>
        {target && <ConfirmDelete upload={target} onCancel={clearTarget} onDone={handleDone} />}
        {!target && !uploads && <p className="text-sm text-gray-500 py-6 text-center">Loading...</p>}
        {!target && uploads?.length === 0 && (
          <p className="text-sm text-gray-500 py-6 text-center" data-testid="no-uploads">
            No uploads to show. Uploads made before this feature was added are not listed.
          </p>
        )}
        {!target && uploads?.length > 0 && (
          <div className="space-y-3">
            {uploads.map((u) => <UploadRow key={u.batch_id} upload={u} onDelete={setTarget} />)}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};
