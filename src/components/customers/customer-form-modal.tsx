'use client';

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import type { Customer } from '@/types/database';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { Input, Label, Select, Textarea } from '@/components/ui/input';
import { toISODate } from '@/lib/utils';

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB
const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

async function compressImageIfNeeded(file: File, maxDim: number): Promise<File> {
  if (!file.type.startsWith('image/')) return file;

  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (!blob || blob.size >= file.size) {
            resolve(file);
            return;
          }
          const baseName = file.name.replace(/\.[^.]+$/, '');
          resolve(new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' }));
        },
        'image/jpeg',
        0.78
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.src = objectUrl;
  });
}

const customerSchema = z.object({
  full_name: z.string().trim().min(2, 'Full name is required'),
  father_or_husband_name: z.string().trim().optional(),
  date_of_birth: z.string().optional(),
  gender: z.enum(['Male', 'Female', 'Other']).optional(),
  mobile_number: z
    .string()
    .trim()
    .regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number'),
  alternative_mobile_number: z
    .string()
    .trim()
    .refine((v) => !v || /^[6-9]\d{9}$/.test(v), 'Enter a valid 10-digit mobile number')
    .optional(),
  email: z
    .string()
    .trim()
    .refine((v) => !v || z.string().email().safeParse(v).success, 'Invalid email address')
    .optional(),
  address: z.string().trim().min(5, 'Address is required'),
  city: z.string().trim().optional(),
  district: z.string().trim().optional(),
  state: z.string().trim().optional(),
  pin_code: z
    .string()
    .trim()
    .refine((v) => !v || /^\d{6}$/.test(v), 'PIN code must be 6 digits')
    .optional(),
  aadhaar_last4: z
    .string()
    .trim()
    .refine((v) => !v || /^\d{4}$/.test(v), 'Enter only the last 4 digits of Aadhaar')
    .optional(),
  pan_number: z
    .string()
    .trim()
    .toUpperCase()
    .refine((v) => !v || /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(v), 'Invalid PAN format (e.g. ABCDE1234F)')
    .optional(),
  registration_date: z.string().min(1, 'Registration date is required'),
  status: z.enum(['active', 'inactive', 'blacklisted']),
  notes: z.string().trim().optional(),
});

type CustomerFormValues = z.infer<typeof customerSchema>;

function FileUploadField({
  label,
  file,
  existingPath,
  onSelect,
  accept = 'image/jpeg,image/png,image/webp,application/pdf',
}: {
  label: string;
  file: File | null;
  existingPath?: string | null;
  onSelect: (file: File | null) => void;
  accept?: string;
}) {
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    if (file.type.startsWith('image/')) {
      const url = URL.createObjectURL(file);
      setPreviewUrl(url);
      return () => URL.revokeObjectURL(url);
    }
    setPreviewUrl(null);
  }, [file]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (!selected) return;
    if (!ACCEPTED_TYPES.includes(selected.type)) {
      toast.error('Only JPG, PNG, WebP, or PDF files are allowed');
      return;
    }
    if (selected.size > MAX_FILE_SIZE) {
      toast.error('File size must be under 5 MB');
      return;
    }
    onSelect(selected);
  };

  return (
    <div className="rounded-lg border border-slate-200 p-3">
      <Label className="mb-2">{label}</Label>
      {previewUrl ? (
        <div className="relative mb-2 h-24 w-full overflow-hidden rounded-md border border-slate-200">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={previewUrl} alt={label} className="h-full w-full object-cover" />
          <button
            type="button"
            onClick={() => onSelect(null)}
            className="absolute right-1 top-1 rounded-full bg-slate-900/70 p-1 text-white"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      ) : file ? (
        <div className="mb-2 flex items-center justify-between rounded-md bg-blue-50 px-2.5 py-1.5 text-xs text-blue-800">
          <span className="truncate">{file.name}</span>
          <button type="button" onClick={() => onSelect(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : existingPath ? (
        <p className="mb-2 text-[11px] text-emerald-700">Existing file uploaded (select to replace)</p>
      ) : null}

      <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-md border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100">
        <Upload className="h-3.5 w-3.5" />
        <span>{file || existingPath ? 'Replace File' : 'Upload File (Max 5MB)'}</span>
        <input type="file" accept={accept} onChange={handleChange} className="hidden" />
      </label>
    </div>
  );
}

export function CustomerFormModal({
  open,
  onClose,
  customer,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  customer?: Customer | null;
  onSuccess: () => void;
}) {
  const isEdit = Boolean(customer);
  const [photoFile, setPhotoFile] = React.useState<File | null>(null);
  const [idProofFile, setIdProofFile] = React.useState<File | null>(null);
  const [addressProofFile, setAddressProofFile] = React.useState<File | null>(null);
  const [saving, setSaving] = React.useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CustomerFormValues>({
    resolver: zodResolver(customerSchema),
    defaultValues: {
      full_name: '',
      father_or_husband_name: '',
      date_of_birth: '',
      gender: 'Male',
      mobile_number: '',
      alternative_mobile_number: '',
      email: '',
      address: '',
      city: '',
      district: '',
      state: '',
      pin_code: '',
      aadhaar_last4: '',
      pan_number: '',
      registration_date: toISODate(new Date()),
      status: 'active',
      notes: '',
    },
  });

  React.useEffect(() => {
    if (open) {
      setPhotoFile(null);
      setIdProofFile(null);
      setAddressProofFile(null);
      if (customer) {
        reset({
          full_name: customer.full_name,
          father_or_husband_name: customer.father_or_husband_name ?? '',
          date_of_birth: customer.date_of_birth ?? '',
          gender: customer.gender ?? 'Male',
          mobile_number: customer.mobile_number,
          alternative_mobile_number: customer.alternative_mobile_number ?? '',
          email: customer.email ?? '',
          address: customer.address,
          city: customer.city ?? '',
          district: customer.district ?? '',
          state: customer.state ?? '',
          pin_code: customer.pin_code ?? '',
          aadhaar_last4: customer.aadhaar_last4 ?? '',
          pan_number: customer.pan_number ?? '',
          registration_date: customer.registration_date,
          status: customer.status,
          notes: customer.notes ?? '',
        });
      } else {
        reset({
          full_name: '',
          father_or_husband_name: '',
          date_of_birth: '',
          gender: 'Male',
          mobile_number: '',
          alternative_mobile_number: '',
          email: '',
          address: '',
          city: '',
          district: '',
          state: '',
          pin_code: '',
          aadhaar_last4: '',
          pan_number: '',
          registration_date: toISODate(new Date()),
          status: 'active',
          notes: '',
        });
      }
    }
  }, [open, customer, reset]);

  const uploadDoc = async (
    supabase: ReturnType<typeof createClient>,
    customerId: string,
    rawFile: File,
    docType: 'customer_photo' | 'id_proof' | 'address_proof'
  ) => {
    const file = await compressImageIfNeeded(
      rawFile,
      docType === 'customer_photo' ? 600 : 1200
    );
    const ext = file.name.split('.').pop()?.toLowerCase() || 'bin';
    const path = `customers/${customerId}/${docType}_${Date.now()}.${ext}`;
    const { error } = await supabase.storage
      .from('finance-documents')
      .upload(path, file, {
        upsert: true,
        contentType: file.type,
        cacheControl: '31536000',
      });

    if (error) throw new Error(`Failed uploading ${docType}: ${error.message}`);

    await supabase.from('loan_documents').insert({
      customer_id: customerId,
      document_type: docType,
      file_name: file.name,
      storage_path: path,
      mime_type: file.type,
      file_size: file.size,
    });

    return path;
  };

  const onSubmit = async (values: CustomerFormValues) => {
    setSaving(true);
    const supabase = createClient();

    try {
      const payload = {
        full_name: values.full_name,
        father_or_husband_name: values.father_or_husband_name || null,
        date_of_birth: values.date_of_birth || null,
        gender: values.gender || null,
        mobile_number: values.mobile_number,
        alternative_mobile_number: values.alternative_mobile_number || null,
        email: values.email || null,
        address: values.address,
        city: values.city || null,
        district: values.district || null,
        state: values.state || null,
        pin_code: values.pin_code || null,
        aadhaar_last4: values.aadhaar_last4 || null,
        pan_number: values.pan_number ? values.pan_number.toUpperCase() : null,
        registration_date: values.registration_date,
        status: values.status,
        notes: values.notes || null,
      };

      let customerId = customer?.id;

      if (isEdit && customerId) {
        const { error } = await supabase.from('customers').update(payload).eq('id', customerId);
        if (error) throw new Error(error.message);
      } else {
        const { data: inserted, error } = await supabase
          .from('customers')
          .insert(payload)
          .select('id')
          .single();
        if (error || !inserted) throw new Error(error?.message || 'Failed to create customer');
        customerId = inserted.id;
      }

      // Upload documents to private storage bucket if provided
      const docUpdates: Record<string, string> = {};
      if (photoFile && customerId) {
        docUpdates.photo_path = await uploadDoc(supabase, customerId, photoFile, 'customer_photo');
      }
      if (idProofFile && customerId) {
        docUpdates.id_proof_path = await uploadDoc(supabase, customerId, idProofFile, 'id_proof');
      }
      if (addressProofFile && customerId) {
        docUpdates.address_proof_path = await uploadDoc(
          supabase,
          customerId,
          addressProofFile,
          'address_proof'
        );
      }

      if (Object.keys(docUpdates).length > 0 && customerId) {
        const { error: updErr } = await supabase
          .from('customers')
          .update(docUpdates)
          .eq('id', customerId);
        if (updErr) throw new Error(updErr.message);
      }

      toast.success(isEdit ? 'Customer updated successfully' : 'Customer created successfully');
      onSuccess();
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save customer';
      toast.error(msg.includes('idx_customers_mobile_unique') ? 'A customer with this mobile number already exists' : msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? `Edit Customer — ${customer?.customer_code}` : 'Add New Customer'}
      description="All personal documents are stored in private encrypted storage."
      maxWidthClass="max-w-3xl"
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <Label>Full Name *</Label>
            <Input {...register('full_name')} placeholder="e.g. Rajesh Kumar" />
            {errors.full_name && <p className="mt-1 text-xs text-red-600">{errors.full_name.message}</p>}
          </div>
          <div>
            <Label>Father / Husband Name</Label>
            <Input {...register('father_or_husband_name')} placeholder="Optional" />
          </div>

          <div>
            <Label>Mobile Number *</Label>
            <Input {...register('mobile_number')} placeholder="10-digit mobile" maxLength={10} />
            {errors.mobile_number && (
              <p className="mt-1 text-xs text-red-600">{errors.mobile_number.message}</p>
            )}
          </div>
          <div>
            <Label>Alternative Mobile Number</Label>
            <Input {...register('alternative_mobile_number')} placeholder="Optional" maxLength={10} />
            {errors.alternative_mobile_number && (
              <p className="mt-1 text-xs text-red-600">{errors.alternative_mobile_number.message}</p>
            )}
          </div>

          <div>
            <Label>Date of Birth</Label>
            <Input type="date" {...register('date_of_birth')} />
          </div>
          <div>
            <Label>Gender</Label>
            <Select {...register('gender')}>
              <option value="Male">Male</option>
              <option value="Female">Female</option>
              <option value="Other">Other</option>
            </Select>
          </div>

          <div>
            <Label>Email</Label>
            <Input type="email" {...register('email')} placeholder="Optional" />
            {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>}
          </div>
          <div>
            <Label>Registration Date *</Label>
            <Input type="date" {...register('registration_date')} />
          </div>

          <div className="sm:col-span-2">
            <Label>Address *</Label>
            <Textarea {...register('address')} placeholder="Door No, Street, Area" />
            {errors.address && <p className="mt-1 text-xs text-red-600">{errors.address.message}</p>}
          </div>

          <div>
            <Label>City</Label>
            <Input {...register('city')} />
          </div>
          <div>
            <Label>District</Label>
            <Input {...register('district')} />
          </div>
          <div>
            <Label>State</Label>
            <Input {...register('state')} />
          </div>
          <div>
            <Label>PIN Code</Label>
            <Input {...register('pin_code')} maxLength={6} placeholder="6-digit PIN" />
            {errors.pin_code && <p className="mt-1 text-xs text-red-600">{errors.pin_code.message}</p>}
          </div>

          <div>
            <Label>Aadhaar Last 4 Digits (Optional)</Label>
            <Input {...register('aadhaar_last4')} maxLength={4} placeholder="e.g. 4821" />
            {errors.aadhaar_last4 && (
              <p className="mt-1 text-xs text-red-600">{errors.aadhaar_last4.message}</p>
            )}
          </div>
          <div>
            <Label>PAN Number (Optional)</Label>
            <Input {...register('pan_number')} maxLength={10} placeholder="ABCDE1234F" className="uppercase" />
            {errors.pan_number && (
              <p className="mt-1 text-xs text-red-600">{errors.pan_number.message}</p>
            )}
          </div>

          <div>
            <Label>Customer Status *</Label>
            <Select {...register('status')}>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="blacklisted">Blacklisted</option>
            </Select>
          </div>
          <div>
            <Label>Notes</Label>
            <Input {...register('notes')} placeholder="Internal remarks" />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <FileUploadField
            label="Customer Photo"
            file={photoFile}
            existingPath={customer?.photo_path}
            onSelect={setPhotoFile}
            accept="image/jpeg,image/png,image/webp"
          />
          <FileUploadField
            label="ID Proof Image"
            file={idProofFile}
            existingPath={customer?.id_proof_path}
            onSelect={setIdProofFile}
          />
          <FileUploadField
            label="Customer Sign"
            file={addressProofFile}
            existingPath={customer?.address_proof_path}
            onSelect={setAddressProofFile}
          />
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? 'Saving...' : isEdit ? 'Update Customer' : 'Create Customer'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
