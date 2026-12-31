#pragma once

#include <qcolor.h>
#include <qpointer.h>
#include <qqmlintegration.h>
#include <qquickitem.h>
#include <qtmetamacros.h>

/// Paints what a ShaderEffectSource shows inside a rounded rectangle. ClippingRectangle normally does this with a
/// shader, which Qt's software renderer does not have, so without this its content would not be drawn at all.
class SoftwareClip: public QQuickItem {
	Q_OBJECT;
	Q_PROPERTY(QQuickItem* source READ source WRITE setSource NOTIFY changed);
	Q_PROPERTY(QColor color MEMBER mColor NOTIFY changed);
	Q_PROPERTY(QColor borderColor MEMBER mBorderColor NOTIFY changed);
	Q_PROPERTY(qreal borderWidth MEMBER mBorderWidth NOTIFY changed);
	Q_PROPERTY(qreal topLeft MEMBER mTopLeft NOTIFY changed);
	Q_PROPERTY(qreal topRight MEMBER mTopRight NOTIFY changed);
	Q_PROPERTY(qreal bottomLeft MEMBER mBottomLeft NOTIFY changed);
	Q_PROPERTY(qreal bottomRight MEMBER mBottomRight NOTIFY changed);
	QML_ELEMENT;

public:
	explicit SoftwareClip(QQuickItem* parent = nullptr);

	[[nodiscard]] QQuickItem* source() const { return this->mSource; }
	void setSource(QQuickItem* source);

signals:
	void changed();

protected:
	QSGNode* updatePaintNode(QSGNode* node, UpdatePaintNodeData* data) override;

private:
	QPointer<QQuickItem> mSource;
	QColor mColor = Qt::white;
	QColor mBorderColor = Qt::black;
	qreal mBorderWidth = 0;
	qreal mTopLeft = 0;
	qreal mTopRight = 0;
	qreal mBottomLeft = 0;
	qreal mBottomRight = 0;
};
