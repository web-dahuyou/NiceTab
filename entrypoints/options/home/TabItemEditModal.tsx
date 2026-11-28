import { useRef, useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Modal, Form, Input, Button } from 'antd';
import type { InputRef } from 'antd';

import { useIntlUtls } from '~/entrypoints/common/hooks/global';
import type { TabItem } from '~/entrypoints/types';

type EditTabFormProps = {
  title?: string;
  url?: string;
};

interface ModalProps {
  visible: boolean;
  data: TabItem;
  type?: 'edit' | 'add';
  title?: string;
  error?: string;
  onOk?: (newData: TabItem) => void | Promise<void>;
  onCancel?: () => void;
}

export default function TabItemEditModal({
  visible = false,
  data,
  type = 'edit',
  title,
  error,
  onOk,
  onCancel,
}: ModalProps) {
  const { $fmt } = useIntlUtls();
  const [form] = Form.useForm<EditTabFormProps>();
  const titleInputRef = useRef<InputRef>(null);
  const submittingRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);

  const modalTitle = useMemo(() => {
    if (title) return title;
    const typeLabel = type === 'edit' ? $fmt('common.edit') : $fmt('common.add');
    return `${typeLabel} ${$fmt('home.tab')}`;
  }, [title, type, $fmt]);

  // 确认编辑
  const handleModalConfirm = useCallback(
    async (values: EditTabFormProps) => {
      if (submittingRef.current) return;
      submittingRef.current = true;
      setSubmitting(true);
      try {
        await onOk?.({ ...data, ...values, url: values.url?.trim() });
      } finally {
        submittingRef.current = false;
        setSubmitting(false);
      }
    },
    [data, onOk],
  );
  // 取消编辑
  const handleModalCancel = useCallback(() => {
    if (submittingRef.current) return;
    form.resetFields();
    onCancel?.();
  }, [form, onCancel]);

  useEffect(() => {
    if (visible) {
      setTimeout(() => {
        titleInputRef.current?.focus();
      }, 30);
    }
  }, [visible]);

  return (
    <Modal
      title={modalTitle}
      width={600}
      centered
      open={visible}
      confirmLoading={submitting}
      cancelButtonProps={{ disabled: submitting }}
      onOk={form.submit}
      onCancel={handleModalCancel}
    >
      <Form
        form={form}
        name="edit-tab-form"
        initialValues={data}
        autoComplete="off"
        disabled={submitting}
        onFinish={handleModalConfirm}
        onFinishFailed={({ outOfDate }) => {
          if (!outOfDate) console.log('必填项校验失败');
        }}
      >
        <Form.Item<EditTabFormProps>
          label={$fmt('common.name')}
          name={'title'}
          rules={[{ required: true }]}
        >
          <Input ref={titleInputRef} />
        </Form.Item>
        <Form.Item<EditTabFormProps>
          label={$fmt('common.url')}
          name={'url'}
          rules={[{ required: true }]}
        >
          <Input />
        </Form.Item>

        {error && <Alert message={error} type="error" showIcon />}

        <Form.Item style={{ display: 'none' }}>
          <Button type="primary" htmlType="submit">
            {$fmt('common.save')}
          </Button>
        </Form.Item>
      </Form>
    </Modal>
  );
}
